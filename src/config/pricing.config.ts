export type BillingCycle = 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'ANNUAL';

export type PlanTier = 'FREE' | 'BASIC' | 'PROFESSIONAL' | 'ENTERPRISE' | 'CUSTOMISED';

export type PricingCurrency = 'INR' | 'USD' | 'EUR';

export type DiscountType = 'PERCENT' | 'FLAT';

export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED';

export type PaymentStatus = 'PAID' | 'PENDING' | 'FAILED' | 'REFUNDED';

export type PricingInquiryStatus = 'NEW' | 'CONTACTED' | 'CONVERTED' | 'CLOSED';

export interface PlanFeatureRestrictions {
  allowApiAccess: boolean;
  allowCustomWorkflows: boolean;
  allowMultiPlant: boolean;
  allowAuditExport: boolean;
  allowAiAssistant: boolean;
  allowWhiteLabel: boolean;
  allowSsoMfa: boolean;
  maxPlants: number;
  maxApiCallsPerMonth: number;
}

export interface PricingPlan {
  id: string;
  code: string;
  name: string;
  tier: PlanTier;
  tagline: string;
  description: string;
  isActive: boolean;
  isPublic: boolean;
  isFeatured: boolean;
  sortOrder: number;
  currency: PricingCurrency;
  // Base organisation pricing per billing cycle (exclusive of GST/tax)
  monthlyPrice: number;
  quarterlyPrice: number;
  halfYearlyPrice: number;
  annualPrice: number;
  // User-based & storage-based charges (exclusive of GST/tax)
  includedUsers: number;
  maxUsers: number; // -1 for unlimited
  pricePerExtraUserMonthly: number;
  includedStorageGb: number;
  maxStorageGb: number; // -1 for unlimited
  pricePerExtraStorageGbMonthly: number;
  // Trial, validity & renewal
  freeTrialDays: number;
  validityDays: number; // e.g., 30 / 365 / 0 for rolling subscription
  autoRenewDefault: boolean;
  renewalReminderDays: number;
  expiryGracePeriodDays: number;
  // Modules, features & restrictions
  includedModules: string[];
  keyFeatures: string[];
  restrictions: PlanFeatureRestrictions;
  ctaLabel: string;
  contactSalesOnly: boolean;
  // Internal fields (NEVER returned to public visitors)
  internalNotes?: string;
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface ModuleAddonPrice {
  moduleKey: string;
  moduleName: string;
  category: string;
  monthlyPrice: number;
  quarterlyPrice: number;
  halfYearlyPrice: number;
  annualPrice: number;
  isActive: boolean;
  updatedAt: string;
}

export interface ServiceChargeItem {
  id: string;
  name: string;
  description: string;
  billingType: 'ONE_TIME' | 'MONTHLY' | 'PER_UNIT';
  unitLabel: string;
  amount: number;
  isActive: boolean;
  updatedAt: string;
}

export interface PricingCoupon {
  id: string;
  code: string;
  label: string;
  discountType: DiscountType;
  discountValue: number; // percent 0-100 or flat currency amount
  applicablePlanIds: string[]; // empty = all plans
  applicableCycles: BillingCycle[]; // empty = all cycles
  maxRedemptions: number; // 0 = unlimited
  usedCount: number;
  minOrderAmount: number;
  validFrom: string;
  validUntil: string;
  isActive: boolean;
  showPublicly: boolean;
  updatedAt: string;
}

export interface OrgPricingOverride {
  organisation_id: string;
  organisationName?: string;
  planId?: string;
  customMonthlyPrice?: number | null;
  customQuarterlyPrice?: number | null;
  customHalfYearlyPrice?: number | null;
  customAnnualPrice?: number | null;
  customUserLimit?: number | null;
  customStorageGbLimit?: number | null;
  customPricePerExtraUserMonthly?: number | null;
  customPricePerExtraStorageGbMonthly?: number | null;
  customDiscountPct?: number | null;
  customModulesAllowed?: string[];
  specialTaxExemption?: boolean;
  contractNotes?: string;
  validUntil?: string;
  isActive: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export interface PricingPolicySettings {
  defaultCurrency: PricingCurrency;
  taxEnabled: boolean;
  taxLabel: string; // e.g., 'GST'
  taxPct: number; // e.g., 18
  hsnSacCode: string;
  pricesIncludeTax: boolean;
  upgradePolicy: 'IMMEDIATE_PRORATED' | 'NEXT_CYCLE' | 'APPROVAL_REQUIRED';
  downgradePolicy: 'END_OF_CYCLE' | 'IMMEDIATE_CREDIT' | 'APPROVAL_REQUIRED';
  allowMidCyclePlanSwitch: boolean;
  allowSelfServiceCancellation: boolean;
  cancellationNoticeDays: number;
  defaultGracePeriodDays: number;
  invoicePrefix: string;
  billingContactNote: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface PricingSubscription {
  id: string;
  organisation_id: string;
  organisationName: string;
  planId: string;
  planName: string;
  tier: PlanTier;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  userSeats: number;
  storageGb: number;
  addonModules: string[];
  couponCode?: string;
  baseAmount: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  currency: PricingCurrency;
  startedAt: string;
  renewsAt: string;
  trialEndsAt?: string;
  expiresAt?: string;
  autoRenew: boolean;
  notes?: string;
  updatedAt: string;
}

export interface PricingPaymentRecord {
  id: string;
  invoiceNo: string;
  subscriptionId: string;
  organisation_id: string;
  organisationName: string;
  amount: number;
  taxAmount: number;
  totalAmount: number;
  currency: PricingCurrency;
  paymentMethod: string;
  referenceNo?: string;
  status: PaymentStatus;
  paidAt: string;
  notes?: string;
  createdAt: string;
}

export interface PricingInquiry {
  id: string;
  referenceId: string;
  inquiryType: 'SUBSCRIBE' | 'CONTACT_SALES';
  planId?: string;
  planName?: string;
  billingCycle: BillingCycle;
  fullName: string;
  organisation: string;
  email: string;
  phone?: string;
  estimatedUsers?: number;
  estimatedStorageGb?: number;
  couponCode?: string;
  message?: string;
  status: PricingInquiryStatus;
  createdAt: string;
  updatedAt: string;
  handledBy?: string;
  adminNotes?: string;
}

export interface PricingState {
  plans: PricingPlan[];
  modulePrices: ModuleAddonPrice[];
  serviceCharges: ServiceChargeItem[];
  coupons: PricingCoupon[];
  orgOverrides: OrgPricingOverride[];
  policies: PricingPolicySettings;
  subscriptions: PricingSubscription[];
  payments: PricingPaymentRecord[];
  inquiries: PricingInquiry[];
  updatedAt: string;
}

export interface PublicPricingPlanDTO {
  id: string;
  code: string;
  name: string;
  tier: PlanTier;
  tagline: string;
  description: string;
  isFeatured: boolean;
  sortOrder: number;
  currency: PricingCurrency;
  monthlyPrice: number;
  quarterlyPrice: number;
  halfYearlyPrice: number;
  annualPrice: number;
  includedUsers: number;
  maxUsers: number;
  pricePerExtraUserMonthly: number;
  includedStorageGb: number;
  maxStorageGb: number;
  pricePerExtraStorageGbMonthly: number;
  freeTrialDays: number;
  validityDays: number;
  autoRenewDefault: boolean;
  includedModules: string[];
  keyFeatures: string[];
  restrictions: PlanFeatureRestrictions;
  ctaLabel: string;
  contactSalesOnly: boolean;
}

export interface PublicPricingResponseDTO {
  ok: true;
  currency: PricingCurrency;
  tax: {
    enabled: boolean;
    label: string;
    pct: number;
    pricesIncludeTax: boolean;
  };
  policies: {
    upgradePolicy: PricingPolicySettings['upgradePolicy'];
    downgradePolicy: PricingPolicySettings['downgradePolicy'];
    allowMidCyclePlanSwitch: boolean;
    billingContactNote: string;
  };
  plans: PublicPricingPlanDTO[];
  addons: Array<Pick<ModuleAddonPrice, 'moduleKey' | 'moduleName' | 'category' | 'monthlyPrice' | 'quarterlyPrice' | 'halfYearlyPrice' | 'annualPrice'>>;
  publicCoupons: Array<Pick<PricingCoupon, 'code' | 'label' | 'discountType' | 'discountValue' | 'validUntil' | 'applicableCycles'>>;
  updatedAt: string;
}

export const BILLING_CYCLE_LABELS: Record<BillingCycle, string> = {
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  HALF_YEARLY: 'Half-Yearly',
  ANNUAL: 'Annual',
};

export const BILLING_CYCLE_MONTHS: Record<BillingCycle, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  HALF_YEARLY: 6,
  ANNUAL: 12,
};

export const CURRENCY_SYMBOLS: Record<PricingCurrency, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
};

export const PLAN_TIER_LABELS: Record<PlanTier, string> = {
  FREE: 'Free',
  BASIC: 'Basic',
  PROFESSIONAL: 'Professional',
  ENTERPRISE: 'Enterprise',
  CUSTOMISED: 'Customised',
};

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function getPlanCyclePrice(
  plan: Pick<PricingPlan, 'monthlyPrice' | 'quarterlyPrice' | 'halfYearlyPrice' | 'annualPrice'>,
  cycle: BillingCycle,
  override?: Pick<
    OrgPricingOverride,
    'customMonthlyPrice' | 'customQuarterlyPrice' | 'customHalfYearlyPrice' | 'customAnnualPrice'
  > | null
): number {
  if (override) {
    if (cycle === 'MONTHLY' && typeof override.customMonthlyPrice === 'number') return roundMoney(override.customMonthlyPrice);
    if (cycle === 'QUARTERLY' && typeof override.customQuarterlyPrice === 'number') return roundMoney(override.customQuarterlyPrice);
    if (cycle === 'HALF_YEARLY' && typeof override.customHalfYearlyPrice === 'number') return roundMoney(override.customHalfYearlyPrice);
    if (cycle === 'ANNUAL' && typeof override.customAnnualPrice === 'number') return roundMoney(override.customAnnualPrice);
  }
  switch (cycle) {
    case 'QUARTERLY':
      return roundMoney(plan.quarterlyPrice);
    case 'HALF_YEARLY':
      return roundMoney(plan.halfYearlyPrice);
    case 'ANNUAL':
      return roundMoney(plan.annualPrice);
    case 'MONTHLY':
    default:
      return roundMoney(plan.monthlyPrice);
  }
}

export function computePlanQuote(params: {
  plan: PricingPlan;
  cycle: BillingCycle;
  userCount?: number;
  storageGb?: number;
  extraModules?: ModuleAddonPrice[];
  coupon?: PricingCoupon | null;
  policies: Pick<PricingPolicySettings, 'taxEnabled' | 'taxPct' | 'pricesIncludeTax'>;
  orgOverride?: OrgPricingOverride | null;
  nowMs?: number;
}): {
  baseCyclePrice: number;
  extraUserCharge: number;
  extraStorageCharge: number;
  addonModulesCharge: number;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  totalAmount: number;
  couponApplied: boolean;
  couponReason?: string;
} {
  const { plan, cycle, extraModules = [], coupon, policies, orgOverride } = params;
  const nowMs = params.nowMs ?? Date.now();
  const months = BILLING_CYCLE_MONTHS[cycle];
  const baseCyclePrice = getPlanCyclePrice(plan, cycle, orgOverride);

  const requestedUsers = Math.max(0, Math.floor(params.userCount ?? plan.includedUsers));
  const extraUsers = Math.max(0, requestedUsers - plan.includedUsers);
  const perUserMonthly =
    orgOverride && typeof orgOverride.customPricePerExtraUserMonthly === 'number'
      ? orgOverride.customPricePerExtraUserMonthly
      : plan.pricePerExtraUserMonthly;
  const extraUserCharge = roundMoney(extraUsers * perUserMonthly * months);

  const requestedStorage = Math.max(0, Math.floor(params.storageGb ?? plan.includedStorageGb));
  const extraStorage = Math.max(0, requestedStorage - plan.includedStorageGb);
  const perGbMonthly =
    orgOverride && typeof orgOverride.customPricePerExtraStorageGbMonthly === 'number'
      ? orgOverride.customPricePerExtraStorageGbMonthly
      : plan.pricePerExtraStorageGbMonthly;
  const extraStorageCharge = roundMoney(extraStorage * perGbMonthly * months);

  const addonModulesCharge = roundMoney(
    extraModules.reduce((sum, mod) => {
      if (!mod.isActive) return sum;
      if (cycle === 'QUARTERLY') return sum + mod.quarterlyPrice;
      if (cycle === 'HALF_YEARLY') return sum + mod.halfYearlyPrice;
      if (cycle === 'ANNUAL') return sum + mod.annualPrice;
      return sum + mod.monthlyPrice;
    }, 0)
  );

  const subtotal = roundMoney(baseCyclePrice + extraUserCharge + extraStorageCharge + addonModulesCharge);

  let discountAmount = 0;
  let couponApplied = false;
  let couponReason: string | undefined;

  if (orgOverride && typeof orgOverride.customDiscountPct === 'number' && orgOverride.customDiscountPct > 0) {
    discountAmount = roundMoney(discountAmount + (subtotal * Math.min(100, orgOverride.customDiscountPct)) / 100);
  }

  if (coupon) {
    const startMs = Date.parse(coupon.validFrom);
    const endMs = Date.parse(coupon.validUntil);
    const validWindow =
      (!Number.isFinite(startMs) || nowMs >= startMs) &&
      (!Number.isFinite(endMs) || nowMs <= endMs);
    const planOk = coupon.applicablePlanIds.length === 0 || coupon.applicablePlanIds.includes(plan.id);
    const cycleOk = coupon.applicableCycles.length === 0 || coupon.applicableCycles.includes(cycle);
    const limitOk = coupon.maxRedemptions === 0 || coupon.usedCount < coupon.maxRedemptions;
    const minOk = subtotal >= coupon.minOrderAmount;

    if (!coupon.isActive) {
      couponReason = 'Coupon is inactive.';
    } else if (!validWindow) {
      couponReason = 'Coupon is outside its validity window.';
    } else if (!planOk) {
      couponReason = 'Coupon does not apply to this plan.';
    } else if (!cycleOk) {
      couponReason = 'Coupon does not apply to this billing cycle.';
    } else if (!limitOk) {
      couponReason = 'Coupon redemption limit reached.';
    } else if (!minOk) {
      couponReason = `Minimum order amount of ${coupon.minOrderAmount} required.`;
    } else {
      const remaining = Math.max(0, roundMoney(subtotal - discountAmount));
      const cDisc =
        coupon.discountType === 'PERCENT'
          ? roundMoney((remaining * Math.min(100, Math.max(0, coupon.discountValue))) / 100)
          : roundMoney(Math.min(remaining, Math.max(0, coupon.discountValue)));
      discountAmount = roundMoney(Math.min(subtotal, discountAmount + cDisc));
      couponApplied = true;
    }
  }

  const netAmount = Math.max(0, roundMoney(subtotal - discountAmount));
  const taxExempt = Boolean(orgOverride?.specialTaxExemption);
  const taxPct = policies.taxEnabled && !taxExempt ? Math.max(0, policies.taxPct) : 0;

  let taxableAmount = netAmount;
  let taxAmount = 0;
  let totalAmount = netAmount;

  if (taxPct > 0) {
    if (policies.pricesIncludeTax) {
      taxableAmount = roundMoney(netAmount / (1 + taxPct / 100));
      taxAmount = roundMoney(netAmount - taxableAmount);
      totalAmount = netAmount;
    } else {
      taxableAmount = netAmount;
      taxAmount = roundMoney((netAmount * taxPct) / 100);
      totalAmount = roundMoney(netAmount + taxAmount);
    }
  }

  return {
    baseCyclePrice,
    extraUserCharge,
    extraStorageCharge,
    addonModulesCharge,
    subtotal,
    discountAmount,
    taxableAmount,
    taxAmount,
    totalAmount,
    couponApplied,
    couponReason,
  };
}

export function toPublicPricingPlan(plan: PricingPlan): PublicPricingPlanDTO {
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    tier: plan.tier,
    tagline: plan.tagline,
    description: plan.description,
    isFeatured: plan.isFeatured,
    sortOrder: plan.sortOrder,
    currency: plan.currency,
    monthlyPrice: plan.monthlyPrice,
    quarterlyPrice: plan.quarterlyPrice,
    halfYearlyPrice: plan.halfYearlyPrice,
    annualPrice: plan.annualPrice,
    includedUsers: plan.includedUsers,
    maxUsers: plan.maxUsers,
    pricePerExtraUserMonthly: plan.pricePerExtraUserMonthly,
    includedStorageGb: plan.includedStorageGb,
    maxStorageGb: plan.maxStorageGb,
    pricePerExtraStorageGbMonthly: plan.pricePerExtraStorageGbMonthly,
    freeTrialDays: plan.freeTrialDays,
    validityDays: plan.validityDays,
    autoRenewDefault: plan.autoRenewDefault,
    includedModules: [...plan.includedModules],
    keyFeatures: [...plan.keyFeatures],
    restrictions: { ...plan.restrictions },
    ctaLabel: plan.ctaLabel,
    contactSalesOnly: plan.contactSalesOnly,
  };
}

export function createDefaultPricingState(nowIso = new Date().toISOString()): PricingState {
  const defaultRestrictions = (tier: PlanTier): PlanFeatureRestrictions => {
    if (tier === 'FREE') {
      return {
        allowApiAccess: false,
        allowCustomWorkflows: false,
        allowMultiPlant: false,
        allowAuditExport: false,
        allowAiAssistant: false,
        allowWhiteLabel: false,
        allowSsoMfa: true,
        maxPlants: 1,
        maxApiCallsPerMonth: 5000,
      };
    }
    if (tier === 'BASIC') {
      return {
        allowApiAccess: true,
        allowCustomWorkflows: false,
        allowMultiPlant: false,
        allowAuditExport: true,
        allowAiAssistant: false,
        allowWhiteLabel: false,
        allowSsoMfa: true,
        maxPlants: 2,
        maxApiCallsPerMonth: 50000,
      };
    }
    if (tier === 'PROFESSIONAL') {
      return {
        allowApiAccess: true,
        allowCustomWorkflows: true,
        allowMultiPlant: true,
        allowAuditExport: true,
        allowAiAssistant: true,
        allowWhiteLabel: false,
        allowSsoMfa: true,
        maxPlants: 5,
        maxApiCallsPerMonth: 250000,
      };
    }
    return {
      allowApiAccess: true,
      allowCustomWorkflows: true,
      allowMultiPlant: true,
      allowAuditExport: true,
      allowAiAssistant: true,
      allowWhiteLabel: true,
      allowSsoMfa: true,
      maxPlants: -1,
      maxApiCallsPerMonth: -1,
    };
  };

  const plans: PricingPlan[] = [
    {
      id: 'plan-free',
      code: 'FREE',
      name: 'Starter Free',
      tier: 'FREE',
      tagline: 'Evaluate core ERP workflows with a compact team.',
      description: 'Foundational multi-tenant workspace for small teams validating master data and approval flows.',
      isActive: true,
      isPublic: true,
      isFeatured: false,
      sortOrder: 1,
      currency: 'INR',
      monthlyPrice: 0,
      quarterlyPrice: 0,
      halfYearlyPrice: 0,
      annualPrice: 0,
      includedUsers: 5,
      maxUsers: 5,
      pricePerExtraUserMonthly: 0,
      includedStorageGb: 5,
      maxStorageGb: 5,
      pricePerExtraStorageGbMonthly: 0,
      freeTrialDays: 0,
      validityDays: 30,
      autoRenewDefault: true,
      renewalReminderDays: 7,
      expiryGracePeriodDays: 7,
      includedModules: ['Executive Cockpit', 'MM — Procurement', 'WM — Warehouse', 'Admin RBAC & Audit'],
      keyFeatures: [
        'Up to 5 organisation users',
        '5 GB encrypted document storage',
        'Role-based access & immutable audit log',
        'Community documentation & guides',
      ],
      restrictions: defaultRestrictions('FREE'),
      ctaLabel: 'Start Free',
      contactSalesOnly: false,
      internalNotes: 'Seeded default free tier. Fully editable by Super-Super Admin.',
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedBy: 'SYSTEM_SEED',
    },
    {
      id: 'plan-basic',
      code: 'BASIC',
      name: 'Basic Operations',
      tier: 'BASIC',
      tagline: 'Unified procurement, inventory, sales, and GST finance.',
      description: 'Purpose-built for growing businesses replacing spreadsheets with connected ERP ledgers.',
      isActive: true,
      isPublic: true,
      isFeatured: false,
      sortOrder: 2,
      currency: 'INR',
      monthlyPrice: 4999,
      quarterlyPrice: 13999,
      halfYearlyPrice: 26999,
      annualPrice: 49999,
      includedUsers: 15,
      maxUsers: 50,
      pricePerExtraUserMonthly: 299,
      includedStorageGb: 50,
      maxStorageGb: 250,
      pricePerExtraStorageGbMonthly: 18,
      freeTrialDays: 14,
      validityDays: 30,
      autoRenewDefault: true,
      renewalReminderDays: 10,
      expiryGracePeriodDays: 7,
      includedModules: [
        'Executive Cockpit',
        'MM — Procurement',
        'WM — Warehouse',
        'SD — Sales & Distribution',
        'FI — Finance & GST',
        'Gate Pass',
        'Admin RBAC & Audit',
      ],
      keyFeatures: [
        '15 users included (scalable to 50)',
        '50 GB storage with optional expansion',
        '14-day free trial included',
        'Maker-Checker approvals & GST invoicing',
      ],
      restrictions: defaultRestrictions('BASIC'),
      ctaLabel: 'Subscribe Now',
      contactSalesOnly: false,
      internalNotes: 'Seeded default Basic plan.',
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedBy: 'SYSTEM_SEED',
    },
    {
      id: 'plan-professional',
      code: 'PROFESSIONAL',
      name: 'Professional Suite',
      tier: 'PROFESSIONAL',
      tagline: 'Full manufacturing, QMS/LIMS, EDMS, LMS, and payroll.',
      description: 'Recommended for regulated manufacturers, labs, and multi-site enterprises needing end-to-end control.',
      isActive: true,
      isPublic: true,
      isFeatured: true,
      sortOrder: 3,
      currency: 'INR',
      monthlyPrice: 14999,
      quarterlyPrice: 41999,
      halfYearlyPrice: 80999,
      annualPrice: 149999,
      includedUsers: 50,
      maxUsers: 250,
      pricePerExtraUserMonthly: 249,
      includedStorageGb: 250,
      maxStorageGb: 2000,
      pricePerExtraStorageGbMonthly: 15,
      freeTrialDays: 14,
      validityDays: 30,
      autoRenewDefault: true,
      renewalReminderDays: 14,
      expiryGracePeriodDays: 10,
      includedModules: [
        'All Basic Modules',
        'PP — Manufacturing & eBMR',
        'QM — Quality Management & CAPA',
        'LIMS — Laboratory Execution',
        'EDMS & GMP/SOP Training (LMS)',
        'PM — Plant Maintenance',
        'HCM & Payroll Engine',
        'CO — Controlling & PS — Projects',
        'AI Assistant (Sahayak)',
      ],
      keyFeatures: [
        '50 users & 250 GB storage included',
        'Multi-plant workflows & electronic signatures',
        'Controlled SOP lifecycle linked to training',
        'Sahayak AI assistant & BI executive reports',
      ],
      restrictions: defaultRestrictions('PROFESSIONAL'),
      ctaLabel: 'Subscribe Now',
      contactSalesOnly: false,
      internalNotes: 'Seeded featured Professional tier.',
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedBy: 'SYSTEM_SEED',
    },
    {
      id: 'plan-enterprise',
      code: 'ENTERPRISE',
      name: 'Enterprise Custom',
      tier: 'ENTERPRISE',
      tagline: 'Dedicated governance, unlimited scale, and custom SLAs.',
      description: 'Tailored deployment covering Global GRC, Enterprise Suite, hardware connectors, and priority support.',
      isActive: true,
      isPublic: true,
      isFeatured: false,
      sortOrder: 4,
      currency: 'INR',
      monthlyPrice: 39999,
      quarterlyPrice: 113999,
      halfYearlyPrice: 219999,
      annualPrice: 399999,
      includedUsers: 200,
      maxUsers: -1,
      pricePerExtraUserMonthly: 199,
      includedStorageGb: 1000,
      maxStorageGb: -1,
      pricePerExtraStorageGbMonthly: 12,
      freeTrialDays: 30,
      validityDays: 365,
      autoRenewDefault: true,
      renewalReminderDays: 30,
      expiryGracePeriodDays: 15,
      includedModules: [
        'All Professional Modules',
        'Global Regulatory Compliance',
        'Enterprise Email & Archive',
        'AMS, PAM360 & AD Audit Suite',
        'LIMS Instrument & Weighbridge Integrations',
        'White-label Branding & Dedicated Onboarding',
      ],
      keyFeatures: [
        'Unlimited users, plants & custom modules',
        '1 TB storage with custom overage pricing',
        'Organisation-wise customised contract terms',
        '30-day pilot evaluation & dedicated SLA',
      ],
      restrictions: defaultRestrictions('ENTERPRISE'),
      ctaLabel: 'Contact Sales',
      contactSalesOnly: true,
      internalNotes: 'Seeded Enterprise tier.',
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedBy: 'SYSTEM_SEED',
    },
  ];

  const modulePrices: ModuleAddonPrice[] = [
    {
      moduleKey: 'suite_lims',
      moduleName: 'LIMS — Laboratory Information Management',
      category: 'Quality & R&D',
      monthlyPrice: 2499,
      quarterlyPrice: 6999,
      halfYearlyPrice: 13499,
      annualPrice: 24999,
      isActive: true,
      updatedAt: nowIso,
    },
    {
      moduleKey: 'suite_edms',
      moduleName: 'EDMS — Controlled Documents',
      category: 'Documents & LMS',
      monthlyPrice: 1999,
      quarterlyPrice: 5699,
      halfYearlyPrice: 10799,
      annualPrice: 19999,
      isActive: true,
      updatedAt: nowIso,
    },
    {
      moduleKey: 'payroll',
      moduleName: 'Statutory Payroll Engine',
      category: 'Workforce',
      monthlyPrice: 1499,
      quarterlyPrice: 4199,
      halfYearlyPrice: 7999,
      annualPrice: 14999,
      isActive: true,
      updatedAt: nowIso,
    },
    {
      moduleKey: 'suite_email',
      moduleName: 'Enterprise Email & Archive',
      category: 'Communication',
      monthlyPrice: 1299,
      quarterlyPrice: 3699,
      halfYearlyPrice: 6999,
      annualPrice: 12999,
      isActive: true,
      updatedAt: nowIso,
    },
    {
      moduleKey: 'suite_bi',
      moduleName: 'Executive BI & Predictive Insights',
      category: 'Intelligence',
      monthlyPrice: 1999,
      quarterlyPrice: 5699,
      halfYearlyPrice: 10799,
      annualPrice: 19999,
      isActive: true,
      updatedAt: nowIso,
    },
  ];

  const serviceCharges: ServiceChargeItem[] = [
    {
      id: 'svc-onboarding',
      name: 'Dedicated Implementation & Master Data Onboarding',
      description: 'Guided ERP configuration, role matrix setup, and initial spreadsheet migration.',
      billingType: 'ONE_TIME',
      unitLabel: 'per engagement',
      amount: 25000,
      isActive: true,
      updatedAt: nowIso,
    },
    {
      id: 'svc-instrument',
      name: 'Direct Instrument / Weighbridge Connector Setup',
      description: 'Web Serial or LIMS hardware interface commissioning and test verification.',
      billingType: 'PER_UNIT',
      unitLabel: 'per instrument',
      amount: 7500,
      isActive: true,
      updatedAt: nowIso,
    },
    {
      id: 'svc-storage-block',
      name: 'Additional Encrypted Cloud Storage (100 GB)',
      description: 'Expand tenant document, SOP, and backup storage capacity.',
      billingType: 'MONTHLY',
      unitLabel: 'per 100 GB / month',
      amount: 1200,
      isActive: true,
      updatedAt: nowIso,
    },
  ];

  const coupons: PricingCoupon[] = [];

  const policies: PricingPolicySettings = {
    defaultCurrency: 'INR',
    taxEnabled: true,
    taxLabel: 'GST',
    taxPct: 18,
    hsnSacCode: '998314',
    pricesIncludeTax: false,
    upgradePolicy: 'IMMEDIATE_PRORATED',
    downgradePolicy: 'END_OF_CYCLE',
    allowMidCyclePlanSwitch: true,
    allowSelfServiceCancellation: false,
    cancellationNoticeDays: 30,
    defaultGracePeriodDays: 7,
    invoicePrefix: 'INV-DAPP',
    billingContactNote: 'All enterprise quotes and tax invoices are issued with applicable GST. Custom multi-year agreements are available via Contact Sales.',
    updatedAt: nowIso,
    updatedBy: 'SYSTEM_SEED',
  };

  return {
    plans,
    modulePrices,
    serviceCharges,
    coupons,
    orgOverrides: [],
    policies,
    subscriptions: [],
    payments: [],
    inquiries: [],
    updatedAt: nowIso,
  };
}
