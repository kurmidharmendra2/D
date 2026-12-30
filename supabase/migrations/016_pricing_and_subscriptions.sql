-- Non-destructive Pricing, Subscriptions, Coupons, Billing & Sales Inquiries schema
-- Mirrors the authoritative ErpDatabaseState.pricingState payload for PostgreSQL deployments.

CREATE TABLE IF NOT EXISTS pricing_plans (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tier TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  monthly_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  quarterly_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  half_yearly_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  annual_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  included_users INTEGER NOT NULL DEFAULT 0,
  max_users INTEGER NOT NULL DEFAULT -1,
  price_per_extra_user_monthly NUMERIC(14,2) NOT NULL DEFAULT 0,
  included_storage_gb INTEGER NOT NULL DEFAULT 0,
  max_storage_gb INTEGER NOT NULL DEFAULT -1,
  price_per_extra_storage_gb_monthly NUMERIC(14,2) NOT NULL DEFAULT 0,
  free_trial_days INTEGER NOT NULL DEFAULT 0,
  validity_days INTEGER NOT NULL DEFAULT 30,
  auto_renew_default BOOLEAN NOT NULL DEFAULT TRUE,
  renewal_reminder_days INTEGER NOT NULL DEFAULT 7,
  expiry_grace_period_days INTEGER NOT NULL DEFAULT 7,
  included_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  key_features JSONB NOT NULL DEFAULT '[]'::jsonb,
  restrictions JSONB NOT NULL DEFAULT '{}'::jsonb,
  cta_label TEXT NOT NULL DEFAULT 'Subscribe Now',
  contact_sales_only BOOLEAN NOT NULL DEFAULT FALSE,
  internal_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS pricing_module_addons (
  module_key TEXT PRIMARY KEY,
  module_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  monthly_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  quarterly_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  half_yearly_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  annual_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pricing_service_charges (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  billing_type TEXT NOT NULL,
  unit_label TEXT NOT NULL DEFAULT '',
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pricing_coupons (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  discount_type TEXT NOT NULL,
  discount_value NUMERIC(14,2) NOT NULL DEFAULT 0,
  applicable_plan_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  applicable_cycles JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_redemptions INTEGER NOT NULL DEFAULT 0,
  used_count INTEGER NOT NULL DEFAULT 0,
  min_order_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  valid_from TIMESTAMPTZ NOT NULL,
  valid_until TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  show_publicly BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pricing_org_overrides (
  organisation_id TEXT PRIMARY KEY,
  plan_id TEXT,
  custom_monthly_price NUMERIC(14,2),
  custom_quarterly_price NUMERIC(14,2),
  custom_half_yearly_price NUMERIC(14,2),
  custom_annual_price NUMERIC(14,2),
  custom_user_limit INTEGER,
  custom_storage_gb_limit INTEGER,
  custom_price_per_extra_user_monthly NUMERIC(14,2),
  custom_price_per_extra_storage_gb_monthly NUMERIC(14,2),
  custom_discount_pct NUMERIC(6,2),
  custom_modules_allowed JSONB,
  special_tax_exemption BOOLEAN NOT NULL DEFAULT FALSE,
  contract_notes TEXT,
  valid_until TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS pricing_policies (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  default_currency TEXT NOT NULL DEFAULT 'INR',
  tax_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  tax_label TEXT NOT NULL DEFAULT 'GST',
  tax_pct NUMERIC(6,2) NOT NULL DEFAULT 18,
  hsn_sac_code TEXT NOT NULL DEFAULT '998314',
  prices_include_tax BOOLEAN NOT NULL DEFAULT FALSE,
  upgrade_policy TEXT NOT NULL DEFAULT 'IMMEDIATE_PRORATED',
  downgrade_policy TEXT NOT NULL DEFAULT 'END_OF_CYCLE',
  allow_mid_cycle_plan_switch BOOLEAN NOT NULL DEFAULT TRUE,
  allow_self_service_cancellation BOOLEAN NOT NULL DEFAULT FALSE,
  cancellation_notice_days INTEGER NOT NULL DEFAULT 30,
  default_grace_period_days INTEGER NOT NULL DEFAULT 7,
  invoice_prefix TEXT NOT NULL DEFAULT 'INV-DAPP',
  billing_contact_note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS pricing_subscriptions (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  organisation_name TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  tier TEXT NOT NULL,
  billing_cycle TEXT NOT NULL,
  status TEXT NOT NULL,
  user_seats INTEGER NOT NULL DEFAULT 0,
  storage_gb INTEGER NOT NULL DEFAULT 0,
  addon_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  coupon_code TEXT,
  base_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  started_at TIMESTAMPTZ NOT NULL,
  renews_at TIMESTAMPTZ NOT NULL,
  trial_ends_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pricing_payments (
  id TEXT PRIMARY KEY,
  invoice_no TEXT NOT NULL UNIQUE,
  subscription_id TEXT NOT NULL,
  organisation_id TEXT NOT NULL,
  organisation_name TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_method TEXT NOT NULL,
  reference_no TEXT,
  status TEXT NOT NULL,
  paid_at TIMESTAMPTZ NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pricing_inquiries (
  id TEXT PRIMARY KEY,
  reference_id TEXT NOT NULL UNIQUE,
  inquiry_type TEXT NOT NULL,
  plan_id TEXT,
  plan_name TEXT,
  billing_cycle TEXT NOT NULL,
  full_name TEXT NOT NULL,
  organisation TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  estimated_users INTEGER,
  estimated_storage_gb INTEGER,
  coupon_code TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'NEW',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  handled_by TEXT,
  admin_notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_pricing_plans_active_public ON pricing_plans (is_active, is_public, sort_order);
CREATE INDEX IF NOT EXISTS idx_pricing_subscriptions_org ON pricing_subscriptions (organisation_id);
CREATE INDEX IF NOT EXISTS idx_pricing_payments_org ON pricing_payments (organisation_id);
CREATE INDEX IF NOT EXISTS idx_pricing_inquiries_status ON pricing_inquiries (status, created_at DESC);
