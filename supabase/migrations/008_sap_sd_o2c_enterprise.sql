-- ============================================================================
-- Migration 008: SAP SD Enterprise Order-to-Cash (O2C) Upgrade
-- Additive, multi-tenant, PostgreSQL 15+ / Supabase compatible.
-- Every table enforces FORCE ROW LEVEL SECURITY scoped by organisation_id.
-- Preserves all existing tables from migrations 001–007.
-- ============================================================================

-- 1. Enterprise Structure (Sales Org / Dist Channel / Division / Shipping Point)
CREATE TABLE IF NOT EXISTS public.sd_enterprise_areas (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  company_code            TEXT NOT NULL DEFAULT '1000',
  sales_org               TEXT NOT NULL,
  distribution_channel    TEXT NOT NULL,
  division                TEXT NOT NULL,
  sales_office            TEXT,
  sales_group             TEXT,
  plant_code              TEXT NOT NULL DEFAULT 'P100',
  shipping_point          TEXT NOT NULL DEFAULT 'SHP1',
  loading_point           TEXT DEFAULT 'LP01',
  storage_location        TEXT DEFAULT 'FG01',
  credit_control_area     TEXT DEFAULT 'CCA1',
  transport_plan_point    TEXT DEFAULT 'TPP1',
  valid_from              DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_to                DATE,
  status                  TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, sales_org, distribution_channel, division)
);

-- 2. Pricing Condition Technique (Tables / Records / Scales / Validity)
CREATE TABLE IF NOT EXISTS public.sd_pricing_conditions (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  condition_type          TEXT NOT NULL CHECK (condition_type IN (
    'PR00', 'K004', 'K005', 'K007', 'RA00', 'KF00', 'INSU', 'PACK', 'ZSUR', 'REBATE'
  )),
  description             TEXT NOT NULL,
  customer_id             TEXT,
  material_code           TEXT,
  min_qty                 NUMERIC(18,4) NOT NULL DEFAULT 1,
  value_type              TEXT NOT NULL CHECK (value_type IN ('FIXED_PRICE', 'PERCENT_DISCOUNT', 'PERCENT_SURCHARGE', 'FIXED_AMOUNT')),
  value                   NUMERIC(18,4) NOT NULL,
  currency                TEXT NOT NULL DEFAULT 'INR',
  min_selling_price       NUMERIC(18,4),
  max_discount_pct        NUMERIC(7,4),
  valid_from              DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_to                DATE,
  status                  TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LOCKED', 'EXPIRED')),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Customer Inquiries (Stage 1 O2C)
CREATE TABLE IF NOT EXISTS public.sd_inquiries (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  inquiry_no              TEXT NOT NULL,
  customer_id             TEXT NOT NULL,
  customer_name           TEXT NOT NULL,
  customer_ref            TEXT,
  material_code           TEXT NOT NULL,
  material_name           TEXT NOT NULL,
  requested_qty           NUMERIC(18,4) NOT NULL CHECK (requested_qty > 0),
  uom                     TEXT NOT NULL,
  target_delivery_date    DATE NOT NULL,
  sales_employee          TEXT,
  follow_up_date          DATE,
  status                  TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CONVERTED', 'CLOSED', 'LOST')),
  converted_quote_no      TEXT,
  created_by              TEXT NOT NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, inquiry_no)
);

-- 4. Sales Contracts & Rebate Agreements
CREATE TABLE IF NOT EXISTS public.sd_contracts (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  contract_no             TEXT NOT NULL,
  customer_id             TEXT NOT NULL,
  customer_name           TEXT NOT NULL,
  material_code           TEXT NOT NULL,
  material_name           TEXT NOT NULL,
  target_qty              NUMERIC(18,4) NOT NULL CHECK (target_qty > 0),
  released_qty            NUMERIC(18,4) NOT NULL DEFAULT 0,
  contract_rate           NUMERIC(18,4) NOT NULL CHECK (contract_rate >= 0),
  target_value            NUMERIC(18,4) NOT NULL,
  rebate_pct              NUMERIC(7,4) NOT NULL DEFAULT 0,
  rebate_accrued          NUMERIC(18,4) NOT NULL DEFAULT 0,
  valid_from              DATE NOT NULL,
  valid_to                DATE NOT NULL,
  status                  TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXPIRED', 'CLOSED')),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, contract_no)
);

-- 5. Outbound Deliveries (Delivery Due, Partial Delivery, Picking, Packing, PGI)
CREATE TABLE IF NOT EXISTS public.sd_deliveries (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  delivery_no             TEXT NOT NULL,
  so_id                   TEXT NOT NULL,
  so_number               TEXT NOT NULL,
  customer_id             TEXT NOT NULL,
  customer_name           TEXT NOT NULL,
  material_code           TEXT NOT NULL,
  material_name           TEXT NOT NULL,
  batch_number            TEXT,
  expiry_date             DATE,
  delivery_qty            NUMERIC(18,4) NOT NULL CHECK (delivery_qty > 0),
  picked_qty              NUMERIC(18,4) NOT NULL DEFAULT 0,
  uom                     TEXT NOT NULL,
  plant_code              TEXT NOT NULL DEFAULT 'P100',
  shipping_point          TEXT NOT NULL DEFAULT 'SHP1',
  storage_location        TEXT NOT NULL DEFAULT 'FG01',
  handling_unit_id        TEXT,
  gross_weight_kg         NUMERIC(12,3),
  net_weight_kg           NUMERIC(12,3),
  picking_status          TEXT NOT NULL DEFAULT 'OPEN' CHECK (picking_status IN ('OPEN', 'PICKED', 'SHORT_PICK')),
  packing_status          TEXT NOT NULL DEFAULT 'OPEN' CHECK (packing_status IN ('OPEN', 'PACKED')),
  pgi_status              TEXT NOT NULL DEFAULT 'PENDING' CHECK (pgi_status IN ('PENDING', 'POSTED', 'REVERSED')),
  pgi_mat_doc_no          TEXT,
  pgi_reversal_doc_no     TEXT,
  billing_status          TEXT NOT NULL DEFAULT 'PENDING' CHECK (billing_status IN ('PENDING', 'BILLED', 'CANCELLED')),
  invoice_number          TEXT,
  vehicle_number          TEXT,
  transporter_name        TEXT,
  lr_number               TEXT,
  pod_status              TEXT NOT NULL DEFAULT 'PENDING' CHECK (pod_status IN ('PENDING', 'IN_TRANSIT', 'DELIVERED', 'DELAYED')),
  pod_signed_by           TEXT,
  pod_date                TIMESTAMPTZ,
  promised_date           DATE,
  delivery_block          BOOLEAN NOT NULL DEFAULT FALSE,
  idempotency_key         TEXT,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, delivery_no)
);

-- 6. Customer Payments (AR Settlement & Allocation)
CREATE TABLE IF NOT EXISTS public.sd_customer_payments (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  payment_no              TEXT NOT NULL,
  invoice_number          TEXT NOT NULL,
  customer_id             TEXT,
  customer_name           TEXT NOT NULL,
  amount                  NUMERIC(18,4) NOT NULL CHECK (amount > 0),
  payment_mode            TEXT NOT NULL CHECK (payment_mode IN ('NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'LC', 'CASH', 'SWIFT')),
  bank_ref                TEXT,
  gl_doc_no               TEXT NOT NULL,
  payment_date            DATE NOT NULL DEFAULT CURRENT_DATE,
  recorded_by             TEXT NOT NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, payment_no)
);

-- 7. Sales Returns & Reverse Logistics (Mandatory Pharma QA Gate)
CREATE TABLE IF NOT EXISTS public.sd_return_orders (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  return_no               TEXT NOT NULL,
  invoice_number          TEXT NOT NULL,
  so_number               TEXT,
  customer_id             TEXT NOT NULL,
  customer_name           TEXT NOT NULL,
  material_code           TEXT NOT NULL,
  material_name           TEXT NOT NULL,
  batch_number            TEXT NOT NULL,
  return_qty              NUMERIC(18,4) NOT NULL CHECK (return_qty > 0),
  uom                     TEXT NOT NULL,
  reason                  TEXT NOT NULL,
  complaint_ref           TEXT,
  disposition             TEXT NOT NULL DEFAULT 'QUALITY_INSPECTION' CHECK (disposition IN (
    'QUALITY_INSPECTION', 'UNRESTRICTED', 'BLOCKED', 'REWORK', 'REJECTED', 'DESTRUCTION'
  )),
  qa_approved_by          TEXT,
  qa_approved_at          TIMESTAMPTZ,
  credit_note_no          TEXT,
  credit_note_amount      NUMERIC(18,4) NOT NULL DEFAULT 0,
  mat_doc_no              TEXT,
  status                  TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RECEIVED_QI', 'DISPOSED', 'CREDITED')),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, return_no)
);

-- 8. Export Documentation (Currency, LC, LUT/Bond, Shipping Bill, BOL, COO)
CREATE TABLE IF NOT EXISTS public.sd_export_docs (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  export_doc_no           TEXT NOT NULL,
  so_number               TEXT NOT NULL,
  invoice_number          TEXT,
  customer_name           TEXT NOT NULL,
  currency                TEXT NOT NULL DEFAULT 'USD',
  exchange_rate           NUMERIC(14,4) NOT NULL DEFAULT 83.5,
  foreign_amount          NUMERIC(18,4) NOT NULL,
  inr_amount              NUMERIC(18,4) NOT NULL,
  incoterms               TEXT NOT NULL DEFAULT 'CIF',
  lc_number               TEXT,
  lut_bond_ref            TEXT,
  shipping_bill_no        TEXT,
  bill_of_lading_no       TEXT,
  country_of_origin       TEXT NOT NULL DEFAULT 'IN',
  destination_country     TEXT NOT NULL,
  gst_treatment           TEXT NOT NULL DEFAULT 'ZERO_RATED_LUT' CHECK (gst_treatment IN ('ZERO_RATED_LUT', 'IGST_PAID_REFUND', 'SEZ_SUPPLY')),
  forex_realized_amount   NUMERIC(18,4) NOT NULL DEFAULT 0,
  status                  TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'CUSTOMS_FILED', 'SHIPPED', 'REALIZED')),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, export_doc_no)
);

-- 9. GST E-Invoice / E-Way Bill Integration Status Records (Honest Sandbox/Live distinction)
CREATE TABLE IF NOT EXISTS public.sd_gst_einvoice_logs (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  invoice_number          TEXT NOT NULL,
  irn                     TEXT,
  ack_no                  TEXT,
  ack_date                TIMESTAMPTZ,
  integration_mode        TEXT NOT NULL DEFAULT 'NOT_CONFIGURED' CHECK (integration_mode IN ('NOT_CONFIGURED', 'SANDBOX_ADAPTER', 'LIVE_IRP')),
  status                  TEXT NOT NULL DEFAULT 'PENDING_EXTERNAL_API' CHECK (status IN ('PENDING_EXTERNAL_API', 'SANDBOX_GENERATED', 'VERIFIED_LIVE', 'ERROR', 'CANCELLED')),
  idempotency_key         TEXT NOT NULL,
  payload_json            JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message           TEXT,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, idempotency_key)
);

-- 10. Credit Release Override Approvals (Audit-Locked)
CREATE TABLE IF NOT EXISTS public.sd_credit_releases (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  release_no              TEXT NOT NULL,
  so_number               TEXT NOT NULL,
  customer_id             TEXT NOT NULL,
  customer_name           TEXT NOT NULL,
  exposure_amount         NUMERIC(18,4) NOT NULL,
  credit_limit            NUMERIC(18,4) NOT NULL,
  override_reason         TEXT NOT NULL,
  approved_by             TEXT NOT NULL,
  approved_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, release_no)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_sd_deliveries_org_so ON public.sd_deliveries (organisation_id, so_number);
CREATE INDEX IF NOT EXISTS idx_sd_deliveries_org_pgi ON public.sd_deliveries (organisation_id, pgi_status, billing_status);
CREATE INDEX IF NOT EXISTS idx_sd_payments_org_inv ON public.sd_customer_payments (organisation_id, invoice_number);
CREATE INDEX IF NOT EXISTS idx_sd_returns_org_batch ON public.sd_return_orders (organisation_id, batch_number);
CREATE INDEX IF NOT EXISTS idx_sd_pricing_org_type ON public.sd_pricing_conditions (organisation_id, condition_type, status);

-- Force Row Level Security on every SD table
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'sd_enterprise_areas', 'sd_pricing_conditions', 'sd_inquiries', 'sd_contracts',
    'sd_deliveries', 'sd_customer_payments', 'sd_return_orders', 'sd_export_docs',
    'sd_gst_einvoice_logs', 'sd_credit_releases'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS sd_tenant_isolation ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY sd_tenant_isolation ON public.%I USING (organisation_id = current_setting(''app.current_org_id'', true)) WITH CHECK (organisation_id = current_setting(''app.current_org_id'', true));',
      tbl
    );
  END LOOP;
END $$;
