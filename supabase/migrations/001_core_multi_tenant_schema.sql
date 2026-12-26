-- ============================================================================
-- Migration 001: Core Multi-Tenant ERP Schema (PostgreSQL 15+ / Supabase)
-- Dharmendra.ai Studio — Production Hardening & Enterprise Architecture
--
-- Key guarantees:
--   * Strict tenant isolation via organisation_id NOT NULL FKs
--   * Exact decimal arithmetic via NUMERIC(18,4) (no floating-point drift)
--   * Composite tenant-scoped unique constraints for SKUs, batches & documents
--   * Zero predictable default credentials; MFA & lockout fields built in
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Organisations (Tenants)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS organisations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_code   TEXT NOT NULL UNIQUE,
  legal_name          TEXT NOT NULL,
  industry            TEXT NOT NULL DEFAULT 'PHARMA',
  gstin               TEXT,
  country_code        CHAR(2) NOT NULL DEFAULT 'IN',
  base_currency       CHAR(3) NOT NULL DEFAULT 'INR',
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 2. Identity, Lockout, MFA & Sessions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS erp_users (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id           UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  username                  TEXT NOT NULL,
  email                     TEXT NOT NULL,
  mobile                    TEXT,
  full_name                 TEXT NOT NULL,
  role                      TEXT NOT NULL,
  password_hash             TEXT NOT NULL,
  is_super_developer        BOOLEAN NOT NULL DEFAULT FALSE,
  is_active                 BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password      BOOLEAN NOT NULL DEFAULT TRUE,
  failed_login_attempts     INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until              TIMESTAMPTZ,
  last_failed_login_at      TIMESTAMPTZ,
  last_successful_login_at  TIMESTAMPTZ,
  mfa_enabled               BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_encrypted      TEXT,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_users_org_username UNIQUE (organisation_id, username),
  CONSTRAINT uq_users_org_email    UNIQUE (organisation_id, email)
);

CREATE INDEX IF NOT EXISTS idx_erp_users_org_role ON erp_users(organisation_id, role);
CREATE INDEX IF NOT EXISTS idx_erp_users_email_lower ON erp_users(LOWER(email));

CREATE TABLE IF NOT EXISTS sessions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id          UUID NOT NULL REFERENCES erp_users(id) ON DELETE CASCADE,
  token_id         TEXT NOT NULL UNIQUE,
  key_version      TEXT NOT NULL DEFAULT 'v1',
  ip_address       TEXT,
  user_agent       TEXT,
  issued_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at       TIMESTAMPTZ NOT NULL,
  revoked_at       TIMESTAMPTZ,
  revoked_reason   TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_active ON sessions(user_id, expires_at) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_sessions_org ON sessions(organisation_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id          UUID NOT NULL REFERENCES erp_users(id) ON DELETE CASCADE,
  token_hash       TEXT NOT NULL UNIQUE,
  expires_at       TIMESTAMPTZ NOT NULL,
  consumed_at      TIMESTAMPTZ,
  requested_ip     TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 3. RBAC & Granular Multi-Level Privilege Matrix
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS role_matrices (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  role_name        TEXT NOT NULL,
  description      TEXT,
  permissions      JSONB NOT NULL DEFAULT '{}'::jsonb,
  version          INTEGER NOT NULL DEFAULT 1,
  updated_by       UUID REFERENCES erp_users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_role_matrices_org_role UNIQUE (organisation_id, role_name)
);

CREATE TABLE IF NOT EXISTS module_privilege_rules (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  subject_type     TEXT NOT NULL CHECK (subject_type IN ('ROLE', 'USER')),
  subject_id       TEXT NOT NULL,
  module_key       TEXT NOT NULL,
  stage_key        TEXT,
  transaction_key  TEXT,
  field_key        TEXT,
  can_view         BOOLEAN NOT NULL DEFAULT FALSE,
  can_add          BOOLEAN NOT NULL DEFAULT FALSE,
  can_edit         BOOLEAN NOT NULL DEFAULT FALSE,
  can_delete       BOOLEAN NOT NULL DEFAULT FALSE,
  can_print        BOOLEAN NOT NULL DEFAULT FALSE,
  can_approve      BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by       UUID REFERENCES erp_users(id),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_priv_rules_lookup
  ON module_privilege_rules(organisation_id, subject_type, subject_id, module_key);

-- ---------------------------------------------------------------------------
-- 4. Master Data
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS materials (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  sku_code         TEXT NOT NULL,
  name             TEXT NOT NULL,
  category         TEXT NOT NULL DEFAULT 'RAW_MATERIAL',
  uom              TEXT NOT NULL DEFAULT 'KG',
  hsn_code         TEXT,
  gst_rate         NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (gst_rate >= 0),
  standard_cost    NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (standard_cost >= 0),
  reorder_level    NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (reorder_level >= 0),
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  metadata         JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_materials_org_sku UNIQUE (organisation_id, sku_code)
);

CREATE TABLE IF NOT EXISTS vendors (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  vendor_code      TEXT NOT NULL,
  legal_name       TEXT NOT NULL,
  gstin            TEXT,
  email            TEXT,
  phone            TEXT,
  payment_terms    TEXT,
  qualification_status TEXT NOT NULL DEFAULT 'APPROVED',
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  metadata         JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_vendors_org_code UNIQUE (organisation_id, vendor_code)
);

CREATE TABLE IF NOT EXISTS customers (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  customer_code    TEXT NOT NULL,
  legal_name       TEXT NOT NULL,
  gstin            TEXT,
  email            TEXT,
  phone            TEXT,
  credit_limit     NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (credit_limit >= 0),
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  metadata         JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_customers_org_code UNIQUE (organisation_id, customer_code)
);

-- ---------------------------------------------------------------------------
-- 5. Procurement, Warehouse & Inventory Ledger
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS purchase_requisitions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  department       TEXT NOT NULL,
  requested_by     UUID REFERENCES erp_users(id),
  status           TEXT NOT NULL DEFAULT 'DRAFT',
  total_estimated  NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (total_estimated >= 0),
  lines            JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_pr_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  pr_id            UUID REFERENCES purchase_requisitions(id),
  vendor_id        UUID REFERENCES vendors(id),
  status           TEXT NOT NULL DEFAULT 'DRAFT',
  currency         CHAR(3) NOT NULL DEFAULT 'INR',
  subtotal         NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (subtotal >= 0),
  tax_amount       NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (tax_amount >= 0),
  total_amount     NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (total_amount >= 0),
  lines            JSONB NOT NULL DEFAULT '[]'::jsonb,
  approved_by      UUID REFERENCES erp_users(id),
  approved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_po_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS grns (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  po_id            UUID REFERENCES purchase_orders(id),
  vendor_id        UUID REFERENCES vendors(id),
  invoice_number   TEXT,
  status           TEXT NOT NULL DEFAULT 'RECEIVED',
  received_by      UUID REFERENCES erp_users(id),
  received_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  lines            JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_grn_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS warehouse_stock_batches (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  material_id      UUID REFERENCES materials(id),
  sku_code         TEXT NOT NULL,
  batch_no         TEXT NOT NULL,
  warehouse_code   TEXT NOT NULL DEFAULT 'MAIN',
  bin_location     TEXT,
  qc_status        TEXT NOT NULL DEFAULT 'QUARANTINE',
  qty_on_hand      NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (qty_on_hand >= 0),
  qty_reserved     NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (qty_reserved >= 0),
  unit_cost        NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (unit_cost >= 0),
  mfg_date         DATE,
  expiry_date      DATE,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_stock_org_batch UNIQUE (organisation_id, batch_no)
);

CREATE INDEX IF NOT EXISTS idx_stock_org_sku ON warehouse_stock_batches(organisation_id, sku_code);

CREATE TABLE IF NOT EXISTS stock_ledger (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  batch_id         UUID NOT NULL REFERENCES warehouse_stock_batches(id) ON DELETE RESTRICT,
  sku_code         TEXT NOT NULL,
  batch_no         TEXT NOT NULL,
  movement_type    TEXT NOT NULL CHECK (movement_type IN ('GRN_RECEIPT', 'DISPENSE', 'PRODUCTION_IN', 'DISPATCH_OUT', 'ADJUSTMENT', 'RETURN')),
  reference_doc    TEXT NOT NULL,
  qty_delta        NUMERIC(18,4) NOT NULL,
  balance_after    NUMERIC(18,4) NOT NULL CHECK (balance_after >= 0),
  unit_cost        NUMERIC(18,4) NOT NULL DEFAULT 0.0000,
  actor_user_id    UUID REFERENCES erp_users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_ledger_org_time ON stock_ledger(organisation_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 6. Manufacturing, eBMR, Sales & Dispatch
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS production_orders (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  material_id      UUID REFERENCES materials(id),
  batch_no         TEXT NOT NULL,
  planned_qty      NUMERIC(18,4) NOT NULL CHECK (planned_qty > 0),
  actual_qty       NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (actual_qty >= 0),
  status           TEXT NOT NULL DEFAULT 'PLANNED',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_prod_order_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS bmrs (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id      UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number      TEXT NOT NULL,
  production_order_id  UUID REFERENCES production_orders(id),
  batch_no             TEXT NOT NULL,
  status               TEXT NOT NULL DEFAULT 'OPEN',
  steps_data           JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_bmr_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS sales_orders (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  customer_id      UUID REFERENCES customers(id),
  status           TEXT NOT NULL DEFAULT 'DRAFT',
  total_amount     NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (total_amount >= 0),
  lines            JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_so_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS dispatches (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  sales_order_id   UUID REFERENCES sales_orders(id),
  vehicle_no       TEXT,
  status           TEXT NOT NULL DEFAULT 'PENDING',
  dispatched_at    TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_dispatch_org_doc UNIQUE (organisation_id, document_number)
);

-- ---------------------------------------------------------------------------
-- 7. Finance & Double-Entry Ledger
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gl_entries (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  account_code     TEXT NOT NULL,
  debit            NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (debit >= 0),
  credit           NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (credit >= 0),
  currency         CHAR(3) NOT NULL DEFAULT 'INR',
  reference_type   TEXT,
  reference_id     TEXT,
  narration        TEXT,
  posted_by        UUID REFERENCES erp_users(id),
  posted_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);

CREATE INDEX IF NOT EXISTS idx_gl_entries_org_doc ON gl_entries(organisation_id, document_number);

CREATE TABLE IF NOT EXISTS ap_invoices (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  vendor_id        UUID REFERENCES vendors(id),
  po_id            UUID REFERENCES purchase_orders(id),
  total_amount     NUMERIC(18,4) NOT NULL CHECK (total_amount >= 0),
  status           TEXT NOT NULL DEFAULT 'UNPAID',
  due_date         DATE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ap_inv_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS ar_invoices (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  customer_id      UUID REFERENCES customers(id),
  sales_order_id   UUID REFERENCES sales_orders(id),
  total_amount     NUMERIC(18,4) NOT NULL CHECK (total_amount >= 0),
  status           TEXT NOT NULL DEFAULT 'UNPAID',
  due_date         DATE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ar_inv_org_doc UNIQUE (organisation_id, document_number)
);

-- ---------------------------------------------------------------------------
-- 8. Quality (QC/LIMS, QMS, EDMS)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS qc_lots (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  batch_no         TEXT NOT NULL,
  disposition      TEXT NOT NULL DEFAULT 'QUARANTINE',
  results          JSONB NOT NULL DEFAULT '{}'::jsonb,
  tested_by        UUID REFERENCES erp_users(id),
  released_by      UUID REFERENCES erp_users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_qc_lot_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS deviations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  severity         TEXT NOT NULL DEFAULT 'MINOR',
  status           TEXT NOT NULL DEFAULT 'OPEN',
  summary          TEXT NOT NULL,
  root_cause       TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_dev_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS capas (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  deviation_id     UUID REFERENCES deviations(id),
  status           TEXT NOT NULL DEFAULT 'OPEN',
  action_plan      TEXT NOT NULL,
  due_date         DATE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_capa_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS sops (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  title            TEXT NOT NULL,
  version          TEXT NOT NULL DEFAULT '1.0',
  status           TEXT NOT NULL DEFAULT 'DRAFT',
  effective_date   DATE,
  content_sha256   TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sop_org_doc_ver UNIQUE (organisation_id, document_number, version)
);

-- ---------------------------------------------------------------------------
-- 9. HR, Payroll, CMMS, Logistics & Shared Enterprise Records
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS employees (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  employee_code    TEXT NOT NULL,
  full_name        TEXT NOT NULL,
  department       TEXT,
  designation      TEXT,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_emp_org_code UNIQUE (organisation_id, employee_code)
);

CREATE TABLE IF NOT EXISTS payroll_runs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  period_label     TEXT NOT NULL,
  total_gross      NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (total_gross >= 0),
  total_net        NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (total_net >= 0),
  status           TEXT NOT NULL DEFAULT 'DRAFT',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_payroll_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS equipment (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  equipment_code   TEXT NOT NULL,
  name             TEXT NOT NULL,
  calibration_due  DATE,
  status           TEXT NOT NULL DEFAULT 'OPERATIONAL',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_equip_org_code UNIQUE (organisation_id, equipment_code)
);

CREATE TABLE IF NOT EXISTS eway_bills (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  dispatch_id      UUID REFERENCES dispatches(id),
  payload          JSONB NOT NULL DEFAULT '{}'::jsonb,
  status           TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_eway_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS grn_checklists (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number  TEXT NOT NULL,
  grn_id           UUID REFERENCES grns(id),
  sections         JSONB NOT NULL DEFAULT '{}'::jsonb,
  status           TEXT NOT NULL DEFAULT 'COMPLETED',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_grn_chk_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS erp_records (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  module_key       TEXT NOT NULL,
  document_number  TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'OPEN',
  data             JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by       UUID REFERENCES erp_users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_erp_records_org_mod_doc UNIQUE (organisation_id, module_key, document_number)
);

CREATE TABLE IF NOT EXISTS import_logs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  module_key       TEXT NOT NULL,
  file_name        TEXT NOT NULL,
  row_count        INTEGER NOT NULL DEFAULT 0,
  imported_by      UUID REFERENCES erp_users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  idem_key         TEXT NOT NULL,
  operation        TEXT NOT NULL,
  response_json    JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_idem_org_key UNIQUE (organisation_id, idem_key)
);

-- ---------------------------------------------------------------------------
-- 10. Module 12 — Root Control Configuration & Version History
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS root_control_configs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  config_section   TEXT NOT NULL,
  version          INTEGER NOT NULL DEFAULT 1,
  payload          JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by       UUID REFERENCES erp_users(id),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_root_cfg_org_section UNIQUE (organisation_id, config_section)
);

CREATE TABLE IF NOT EXISTS root_config_history (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  config_section   TEXT NOT NULL,
  version          INTEGER NOT NULL,
  before_snapshot  JSONB,
  after_snapshot   JSONB NOT NULL,
  reason_for_change TEXT,
  changed_by       UUID REFERENCES erp_users(id),
  changed_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
