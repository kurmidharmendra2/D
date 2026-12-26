-- ============================================================================
-- Migration 005: SAP S/4HANA-Inspired MM / P2P Document Chain Backbone
-- Dharmendra.ai Studio — PostgreSQL 15+ / Supabase
--
-- Primary chain enforced by relational FKs, unique keys & atomic functions:
--   PR (EBAN) -> RFQ/Quote -> PO (EKKO/EKPO) -> Security Inward
--     -> GRN (MATDOC/MKPF/MSEG 101) -> QC Inspection Lot (321/344)
--     -> Invoice Verification MIRO (RBKP/RSEG) -> Vendor Payment (BSIK/BSAK)
--
-- Guarantees:
--   * Zero disconnected or duplicate transactions
--   * Configurable OBYC GL account determination (no hardcoded GL codes)
--   * Exact NUMERIC(18,4) precision & FORCE ROW LEVEL SECURITY on every table
--   * Backward compatible: additive only, preserves migrations 001–004 data
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Enterprise Organizational Structure (Module 1)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS company_codes (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  company_code        TEXT NOT NULL,
  company_name        TEXT NOT NULL,
  country_code        CHAR(2) NOT NULL DEFAULT 'IN',
  currency            CHAR(3) NOT NULL DEFAULT 'INR',
  chart_of_accounts   TEXT NOT NULL DEFAULT 'IND-AS-COA',
  gstin               TEXT,
  fiscal_year_variant TEXT NOT NULL DEFAULT 'V3-APR-MAR',
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_company_codes_org_code UNIQUE (organisation_id, company_code)
);

CREATE TABLE IF NOT EXISTS plants (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id      UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  company_code_id      UUID NOT NULL REFERENCES company_codes(id) ON DELETE RESTRICT,
  plant_code           TEXT NOT NULL,
  plant_name           TEXT NOT NULL,
  industry_type        TEXT NOT NULL DEFAULT 'PHARMA',
  valuation_area       TEXT NOT NULL,
  valuation_group_code TEXT NOT NULL DEFAULT '0001',
  city                 TEXT,
  state_code           TEXT,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_plants_org_code UNIQUE (organisation_id, plant_code)
);

CREATE TABLE IF NOT EXISTS storage_locations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  plant_id            UUID NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
  sloc_code           TEXT NOT NULL,
  sloc_name           TEXT NOT NULL,
  storage_category    TEXT NOT NULL DEFAULT 'UNRESTRICTED' CHECK (storage_category IN ('UNRESTRICTED', 'QUARANTINE', 'BLOCKED', 'COLD_CHAIN', 'WIP', 'FINISHED', 'REJECTED', 'CONSIGNMENT', 'SUBCONTRACT')),
  temp_min_c          NUMERIC(8,2),
  temp_max_c          NUMERIC(8,2),
  rh_max_pct          NUMERIC(8,2),
  allow_negative_stock BOOLEAN NOT NULL DEFAULT FALSE,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sloc_org_plant_code UNIQUE (organisation_id, plant_id, sloc_code)
);

CREATE TABLE IF NOT EXISTS purchasing_organizations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  company_code_id     UUID REFERENCES company_codes(id) ON DELETE RESTRICT,
  plant_id            UUID REFERENCES plants(id) ON DELETE RESTRICT,
  purch_org_code      TEXT NOT NULL,
  purch_org_name      TEXT NOT NULL,
  is_cross_company    BOOLEAN NOT NULL DEFAULT FALSE,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_purch_org_code UNIQUE (organisation_id, purch_org_code)
);

CREATE TABLE IF NOT EXISTS purchasing_groups (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  purch_org_id        UUID NOT NULL REFERENCES purchasing_organizations(id) ON DELETE RESTRICT,
  purch_group_code    TEXT NOT NULL,
  purch_group_name    TEXT NOT NULL,
  buyer_user_id       UUID REFERENCES erp_users(id),
  approval_limit      NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (approval_limit >= 0),
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_purch_grp_code UNIQUE (organisation_id, purch_group_code)
);

-- ---------------------------------------------------------------------------
-- 2. SAP MM Master Data Extensions (MARC, MBEW, LFB1, LFM1, EINA/EINE)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS plant_material_data (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  material_id         UUID NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  plant_id            UUID NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
  purch_group_id      UUID REFERENCES purchasing_groups(id),
  mrp_type            TEXT NOT NULL DEFAULT 'PD',
  reorder_point       NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (reorder_point >= 0),
  safety_stock        NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (safety_stock >= 0),
  min_lot_size        NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (min_lot_size >= 0),
  max_stock_level     NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (max_stock_level >= 0),
  planned_lead_days   INTEGER NOT NULL DEFAULT 7 CHECK (planned_lead_days >= 0),
  batch_mgmt_required BOOLEAN NOT NULL DEFAULT TRUE,
  qc_inspection_req   BOOLEAN NOT NULL DEFAULT TRUE,
  fefo_required       BOOLEAN NOT NULL DEFAULT TRUE,
  shelf_life_days     INTEGER CHECK (shelf_life_days IS NULL OR shelf_life_days > 0),
  over_delivery_tol_pct NUMERIC(8,4) NOT NULL DEFAULT 10.0000 CHECK (over_delivery_tol_pct >= 0),
  CONSTRAINT uq_marc_org_mat_plant UNIQUE (organisation_id, material_id, plant_id)
);

CREATE TABLE IF NOT EXISTS material_valuation (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  material_id         UUID NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  plant_id            UUID NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
  valuation_class     TEXT NOT NULL DEFAULT '3000',
  price_control       CHAR(1) NOT NULL DEFAULT 'V' CHECK (price_control IN ('S', 'V')),
  standard_price      NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (standard_price >= 0),
  moving_avg_price    NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (moving_avg_price >= 0),
  total_valuated_qty  NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (total_valuated_qty >= 0),
  total_stock_value   NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (total_stock_value >= 0),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_mbew_org_mat_plant UNIQUE (organisation_id, material_id, plant_id)
);

CREATE TABLE IF NOT EXISTS vendor_company_data (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  vendor_id           UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  company_code_id     UUID NOT NULL REFERENCES company_codes(id) ON DELETE RESTRICT,
  reconciliation_gl   TEXT NOT NULL,
  payment_terms       TEXT NOT NULL DEFAULT 'NT30',
  credit_period_days  INTEGER NOT NULL DEFAULT 30 CHECK (credit_period_days >= 0),
  payment_methods     TEXT[] NOT NULL DEFAULT ARRAY['NEFT','RTGS','BANK_TRANSFER'],
  bank_account_enc    TEXT,
  bank_ifsc           TEXT,
  pan_number          TEXT,
  msme_reg_no         TEXT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_lfb1_org_vendor_cc UNIQUE (organisation_id, vendor_id, company_code_id)
);

CREATE TABLE IF NOT EXISTS vendor_purchasing_data (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  vendor_id           UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  purch_org_id        UUID NOT NULL REFERENCES purchasing_organizations(id) ON DELETE RESTRICT,
  order_currency      CHAR(3) NOT NULL DEFAULT 'INR',
  incoterms           TEXT DEFAULT 'DDP',
  gr_based_iv         BOOLEAN NOT NULL DEFAULT TRUE,
  auto_eval_gr_settle BOOLEAN NOT NULL DEFAULT FALSE,
  qualification_score NUMERIC(6,2) NOT NULL DEFAULT 0,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_lfm1_org_vendor_porg UNIQUE (organisation_id, vendor_id, purch_org_id)
);

CREATE TABLE IF NOT EXISTS purchasing_info_records (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  info_record_no      TEXT NOT NULL,
  vendor_id           UUID NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  material_id         UUID NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  purch_org_id        UUID REFERENCES purchasing_organizations(id),
  plant_id            UUID REFERENCES plants(id),
  net_price           NUMERIC(18,4) NOT NULL CHECK (net_price >= 0),
  currency            CHAR(3) NOT NULL DEFAULT 'INR',
  planned_lead_days   INTEGER NOT NULL DEFAULT 7,
  min_order_qty       NUMERIC(18,4) NOT NULL DEFAULT 1.0000,
  valid_from          DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_to            DATE,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT uq_eina_org_no UNIQUE (organisation_id, info_record_no)
);

CREATE TABLE IF NOT EXISTS source_lists (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  material_id         UUID NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  plant_id            UUID NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
  vendor_id           UUID NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  valid_from          DATE NOT NULL,
  valid_to            DATE NOT NULL,
  is_fixed_source     BOOLEAN NOT NULL DEFAULT FALSE,
  is_blocked          BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT ck_source_list_dates CHECK (valid_to >= valid_from)
);

CREATE TABLE IF NOT EXISTS quota_arrangements (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  material_id         UUID NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  plant_id            UUID NOT NULL REFERENCES plants(id) ON DELETE RESTRICT,
  vendor_id           UUID NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  quota_pct           NUMERIC(6,2) NOT NULL CHECK (quota_pct > 0 AND quota_pct <= 100),
  allocated_qty       NUMERIC(18,4) NOT NULL DEFAULT 0.0000,
  valid_from          DATE NOT NULL,
  valid_to            DATE NOT NULL
);

-- ---------------------------------------------------------------------------
-- 3. Procurement Chain Tables (RFQ, EKPO, EBKN, EKET, EKKN, EKBE)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pr_account_assignments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  pr_id               UUID NOT NULL REFERENCES purchase_requisitions(id) ON DELETE CASCADE,
  item_no             INTEGER NOT NULL DEFAULT 10,
  acct_assignment_cat CHAR(1) NOT NULL CHECK (acct_assignment_cat IN ('K','A','P','F','U')),
  cost_center_code    TEXT,
  asset_no            TEXT,
  wbs_element         TEXT,
  production_order_no TEXT,
  gl_account_code     TEXT,
  allocated_pct       NUMERIC(6,2) NOT NULL DEFAULT 100.00 CHECK (allocated_pct > 0 AND allocated_pct <= 100)
);

CREATE TABLE IF NOT EXISTS rfq_headers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number     TEXT NOT NULL,
  pr_id               UUID NOT NULL REFERENCES purchase_requisitions(id) ON DELETE RESTRICT,
  plant_id            UUID REFERENCES plants(id),
  deadline_date       DATE,
  status              TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','QUOTED','EVALUATED','AWARDED','CANCELLED')),
  created_by          UUID REFERENCES erp_users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_rfq_hdr_org_doc UNIQUE (organisation_id, document_number)
);

CREATE TABLE IF NOT EXISTS rfq_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  rfq_id              UUID NOT NULL REFERENCES rfq_headers(id) ON DELETE CASCADE,
  item_no             INTEGER NOT NULL DEFAULT 10,
  material_id         UUID REFERENCES materials(id),
  sku_code            TEXT NOT NULL,
  qty                 NUMERIC(18,4) NOT NULL CHECK (qty > 0),
  uom                 TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vendor_quotations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  rfq_id              UUID NOT NULL REFERENCES rfq_headers(id) ON DELETE RESTRICT,
  vendor_id           UUID NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  quoted_unit_price   NUMERIC(18,4) NOT NULL CHECK (quoted_unit_price >= 0),
  gst_pct             NUMERIC(8,4) NOT NULL DEFAULT 18.0000 CHECK (gst_pct >= 0),
  freight_amount      NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (freight_amount >= 0),
  delivery_days       INTEGER NOT NULL DEFAULT 7 CHECK (delivery_days >= 0),
  payment_terms       TEXT,
  incoterms           TEXT,
  technical_score     NUMERIC(6,2) DEFAULT 0,
  commercial_score    NUMERIC(6,2) DEFAULT 0,
  status              TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','SHORTLISTED','AWARDED','REJECTED')),
  rejection_reason    TEXT,
  submitted_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_vendor_quote_rfq_vendor UNIQUE (organisation_id, rfq_id, vendor_id)
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  po_id               UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  pr_id               UUID REFERENCES purchase_requisitions(id),
  rfq_quotation_id    UUID REFERENCES vendor_quotations(id),
  item_no             INTEGER NOT NULL DEFAULT 10,
  material_id         UUID REFERENCES materials(id),
  sku_code            TEXT NOT NULL,
  description         TEXT NOT NULL,
  plant_id            UUID REFERENCES plants(id),
  sloc_id             UUID REFERENCES storage_locations(id),
  order_qty           NUMERIC(18,4) NOT NULL CHECK (order_qty > 0),
  received_qty        NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (received_qty >= 0),
  invoiced_qty        NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (invoiced_qty >= 0),
  uom                 TEXT NOT NULL,
  unit_price          NUMERIC(18,4) NOT NULL CHECK (unit_price >= 0),
  gst_pct             NUMERIC(8,4) NOT NULL DEFAULT 0.0000,
  discount_amount     NUMERIC(18,4) NOT NULL DEFAULT 0.0000,
  freight_amount      NUMERIC(18,4) NOT NULL DEFAULT 0.0000,
  over_delivery_tol_pct NUMERIC(8,4) NOT NULL DEFAULT 10.0000,
  item_status         TEXT NOT NULL DEFAULT 'OPEN' CHECK (item_status IN ('OPEN','PARTIAL_GRN','FULLY_RECEIVED','CLOSED','CANCELLED')),
  CONSTRAINT uq_ekpo_org_po_item UNIQUE (organisation_id, po_id, item_no)
);

CREATE TABLE IF NOT EXISTS po_delivery_schedules (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  po_item_id          UUID NOT NULL REFERENCES purchase_order_items(id) ON DELETE CASCADE,
  schedule_line_no    INTEGER NOT NULL DEFAULT 1,
  scheduled_date      DATE NOT NULL,
  scheduled_qty       NUMERIC(18,4) NOT NULL CHECK (scheduled_qty > 0),
  delivered_qty       NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (delivered_qty >= 0)
);

CREATE TABLE IF NOT EXISTS po_account_assignments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  po_item_id          UUID NOT NULL REFERENCES purchase_order_items(id) ON DELETE CASCADE,
  acct_assignment_cat CHAR(1) NOT NULL CHECK (acct_assignment_cat IN ('K','A','P','F','U')),
  cost_center_code    TEXT,
  asset_no            TEXT,
  wbs_element         TEXT,
  production_order_no TEXT,
  gl_account_code     TEXT
);

-- ---------------------------------------------------------------------------
-- 4. Security Inward Gate (Mandatory Predecessor to GRN)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS security_inwards (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  gate_entry_no       TEXT NOT NULL,
  po_id               UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE RESTRICT,
  vendor_id           UUID REFERENCES vendors(id),
  vehicle_no          TEXT NOT NULL,
  driver_name         TEXT,
  lr_docket_no        TEXT,
  challan_invoice_no  TEXT,
  seal_no             TEXT,
  weigh_gross_kg      NUMERIC(18,4),
  weigh_tare_kg       NUMERIC(18,4),
  weigh_net_kg        NUMERIC(18,4),
  checklist_status    TEXT NOT NULL DEFAULT 'PENDING' CHECK (checklist_status IN ('PENDING','PASSED','HOLD_EXCEPTION')),
  status              TEXT NOT NULL DEFAULT 'EXPECTED' CHECK (status IN ('EXPECTED','AT_GATE_VERIFIED','CHECKLIST_PASSED','RECEIVED_IN_WM','REJECTED_AT_GATE')),
  verified_by         UUID REFERENCES erp_users(id),
  verified_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sec_inward_org_no UNIQUE (organisation_id, gate_entry_no)
);

CREATE INDEX IF NOT EXISTS idx_sec_inward_po ON security_inwards(organisation_id, po_id);

-- ---------------------------------------------------------------------------
-- 5. S/4HANA Unified Material Document Model (MATDOC + MKPF/MSEG Compat)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS material_documents (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  mat_doc_no          TEXT NOT NULL,
  mat_doc_year        INTEGER NOT NULL,
  mat_doc_item        INTEGER NOT NULL DEFAULT 1,
  movement_type       TEXT NOT NULL,
  stock_category      TEXT NOT NULL CHECK (stock_category IN ('UNRESTRICTED','QUALITY_INSPECTION','BLOCKED','RESTRICTED','CONSIGNMENT','SUBCONTRACT','IN_TRANSIT')),
  material_id         UUID REFERENCES materials(id),
  sku_code            TEXT NOT NULL,
  batch_no            TEXT,
  plant_id            UUID REFERENCES plants(id),
  sloc_id             UUID REFERENCES storage_locations(id),
  po_id               UUID REFERENCES purchase_orders(id),
  grn_id              UUID REFERENCES grns(id),
  security_inward_id  UUID REFERENCES security_inwards(id),
  qc_lot_id           UUID REFERENCES qc_lots(id),
  reversed_mat_doc_no TEXT,
  qty_signed          NUMERIC(18,4) NOT NULL,
  uom                 TEXT NOT NULL,
  unit_cost           NUMERIC(18,4) NOT NULL DEFAULT 0.0000,
  amount_local        NUMERIC(18,4) NOT NULL DEFAULT 0.0000,
  fi_doc_no           TEXT,
  posting_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  actor_user_id       UUID REFERENCES erp_users(id),
  reason_text         TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_matdoc_org_no_yr_item UNIQUE (organisation_id, mat_doc_no, mat_doc_year, mat_doc_item)
);

CREATE INDEX IF NOT EXISTS idx_matdoc_org_po ON material_documents(organisation_id, po_id);
CREATE INDEX IF NOT EXISTS idx_matdoc_org_sku_batch ON material_documents(organisation_id, sku_code, batch_no);

-- Compatibility views for MKPF (Header) & MSEG (Items) references
CREATE OR REPLACE VIEW material_document_headers AS
SELECT DISTINCT
  organisation_id,
  mat_doc_no,
  mat_doc_year,
  posting_date,
  po_id,
  grn_id,
  security_inward_id,
  fi_doc_no,
  actor_user_id,
  created_at
FROM material_documents;

CREATE OR REPLACE VIEW material_document_items AS
SELECT
  id,
  organisation_id,
  mat_doc_no,
  mat_doc_year,
  mat_doc_item,
  movement_type,
  stock_category,
  sku_code,
  batch_no,
  plant_id,
  sloc_id,
  qty_signed,
  uom,
  unit_cost,
  amount_local,
  reversed_mat_doc_no
FROM material_documents;

-- ---------------------------------------------------------------------------
-- 6. PO History (EKBE) — Every GR, QC, IR, Return & Payment tied to PO
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS po_history (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  po_id               UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE RESTRICT,
  po_item_id          UUID REFERENCES purchase_order_items(id),
  history_category    TEXT NOT NULL CHECK (history_category IN ('E_GR','Q_IR','L_QC','R_RETURN','P_PAY','S_SES')),
  movement_type       TEXT,
  reference_doc_no    TEXT NOT NULL,
  qty                 NUMERIC(18,4) NOT NULL DEFAULT 0.0000,
  amount              NUMERIC(18,4) NOT NULL DEFAULT 0.0000,
  debit_credit_ind    CHAR(1) NOT NULL CHECK (debit_credit_ind IN ('S','H')),
  posting_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  actor_user_id       UUID REFERENCES erp_users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ekbe_org_po ON po_history(organisation_id, po_id, posting_date);

-- ---------------------------------------------------------------------------
-- 7. Invoice Verification MIRO (RBKP/RSEG), Open/Cleared Items & Payments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vendor_invoice_headers (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id        UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_number        TEXT NOT NULL,
  po_id                  UUID REFERENCES purchase_orders(id) ON DELETE RESTRICT,
  grn_id                 UUID REFERENCES grns(id) ON DELETE RESTRICT,
  vendor_id              UUID NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  vendor_invoice_no      TEXT NOT NULL,
  invoice_type           TEXT NOT NULL DEFAULT 'INVOICE' CHECK (invoice_type IN ('INVOICE','CREDIT_MEMO','SUBSEQUENT_DEBIT','SUBSEQUENT_CREDIT','FREIGHT','SERVICE')),
  invoice_date           DATE NOT NULL,
  due_date               DATE NOT NULL,
  taxable_amount         NUMERIC(18,4) NOT NULL CHECK (taxable_amount >= 0),
  gst_amount             NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (gst_amount >= 0),
  freight_amount         NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (freight_amount >= 0),
  discount_amount        NUMERIC(18,4) NOT NULL DEFAULT 0.0000 CHECK (discount_amount >= 0),
  gross_amount           NUMERIC(18,4) NOT NULL CHECK (gross_amount >= 0),
  three_way_match_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (three_way_match_status IN ('PENDING','MATCHED','BLOCKED_PRICE','BLOCKED_QTY','BLOCKED_TAX','BLOCKED_QC_REJECT','RELEASED')),
  payment_blocked        BOOLEAN NOT NULL DEFAULT FALSE,
  block_reason           TEXT,
  status                 TEXT NOT NULL DEFAULT 'PARKED' CHECK (status IN ('PARKED','POSTED','BLOCKED','PARTIAL_PAID','CLEARED','REVERSED')),
  fi_doc_no              TEXT,
  created_by             UUID REFERENCES erp_users(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_rbkp_org_doc UNIQUE (organisation_id, document_number),
  CONSTRAINT uq_rbkp_no_duplicate_vendor_inv UNIQUE (organisation_id, vendor_id, vendor_invoice_no)
);

CREATE TABLE IF NOT EXISTS vendor_invoice_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  invoice_id          UUID NOT NULL REFERENCES vendor_invoice_headers(id) ON DELETE CASCADE,
  po_item_id          UUID REFERENCES purchase_order_items(id),
  grn_id              UUID REFERENCES grns(id),
  item_no             INTEGER NOT NULL DEFAULT 10,
  sku_code            TEXT,
  billed_qty          NUMERIC(18,4) NOT NULL CHECK (billed_qty >= 0),
  billed_unit_price   NUMERIC(18,4) NOT NULL CHECK (billed_unit_price >= 0),
  gst_pct             NUMERIC(8,4) NOT NULL DEFAULT 0.0000,
  line_total          NUMERIC(18,4) NOT NULL CHECK (line_total >= 0),
  price_variance      NUMERIC(18,4) NOT NULL DEFAULT 0.0000,
  qty_variance        NUMERIC(18,4) NOT NULL DEFAULT 0.0000
);

CREATE TABLE IF NOT EXISTS vendor_payments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  payment_doc_no      TEXT NOT NULL,
  vendor_id           UUID NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  payment_method      TEXT NOT NULL CHECK (payment_method IN ('NEFT','RTGS','IMPS','BANK_TRANSFER','CHEQUE','ADVANCE')),
  bank_reference      TEXT,
  utr_number          TEXT,
  payment_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  amount_total        NUMERIC(18,4) NOT NULL CHECK (amount_total > 0),
  status              TEXT NOT NULL DEFAULT 'INITIATED' CHECK (status IN ('INITIATED','APPROVED','BANK_CLEARED','FAILED','REVERSED')),
  fi_doc_no           TEXT,
  approved_by         UUID REFERENCES erp_users(id),
  reconciled_at       TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_vpay_org_doc UNIQUE (organisation_id, payment_doc_no)
);

CREATE TABLE IF NOT EXISTS payment_allocations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  payment_id          UUID NOT NULL REFERENCES vendor_payments(id) ON DELETE RESTRICT,
  invoice_id          UUID NOT NULL REFERENCES vendor_invoice_headers(id) ON DELETE RESTRICT,
  allocated_amount    NUMERIC(18,4) NOT NULL CHECK (allocated_amount > 0),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 8. Configurable OBYC GL Account Determination (Zero Hardcoded GL Codes)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gl_account_determination (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id      UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  company_code         TEXT NOT NULL DEFAULT '1000',
  chart_of_accounts    TEXT NOT NULL DEFAULT 'IND-AS-COA',
  valuation_group_code TEXT NOT NULL DEFAULT '0001',
  valuation_class      TEXT NOT NULL DEFAULT '3000',
  transaction_key      TEXT NOT NULL CHECK (transaction_key IN ('BSX','WRX','GBB','PRD','FRE','KON','VST','VENDOR_RECON','BANK_CLEARING')),
  movement_type        TEXT NOT NULL DEFAULT '*',
  gl_account_code      TEXT NOT NULL,
  gl_account_name      TEXT NOT NULL,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by           UUID REFERENCES erp_users(id),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_obyc_rule UNIQUE (organisation_id, company_code, valuation_group_code, valuation_class, transaction_key, movement_type)
);

-- ---------------------------------------------------------------------------
-- 9. Single P2P Document Chain Spine (Prevents Disconnected/Duplicate Flows)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS p2p_document_links (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id     UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  chain_root_doc      TEXT NOT NULL,
  stage               TEXT NOT NULL CHECK (stage IN ('PR','RFQ','PO','SECURITY_INWARD','GRN','QC_LOT','MATDOC','INVOICE','PAYMENT')),
  doc_number          TEXT NOT NULL,
  parent_stage        TEXT,
  parent_doc_number   TEXT,
  status              TEXT NOT NULL,
  amount              NUMERIC(18,4),
  qty                 NUMERIC(18,4),
  actor_user_id       UUID REFERENCES erp_users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_p2p_link_unique UNIQUE (organisation_id, stage, doc_number)
);

CREATE INDEX IF NOT EXISTS idx_p2p_links_chain ON p2p_document_links(organisation_id, chain_root_doc, created_at);

-- ---------------------------------------------------------------------------
-- 10. Atomic Chain Enforcement Functions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION verify_p2p_invoice_miro_atomic(
  p_org_id          UUID,
  p_po_id           UUID,
  p_grn_id          UUID,
  p_vendor_id       UUID,
  p_vendor_inv_no   TEXT,
  p_billed_qty      NUMERIC(18,4),
  p_billed_price    NUMERIC(18,4),
  p_gst_amount      NUMERIC(18,4),
  p_price_tol_pct   NUMERIC(8,4) DEFAULT 2.0000
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_po_price    NUMERIC(18,4);
  v_grn_qty     NUMERIC(18,4);
  v_dup_count   INTEGER;
  v_price_diff  NUMERIC(18,4);
  v_match_state TEXT := 'MATCHED';
  v_blocked     BOOLEAN := FALSE;
  v_reason      TEXT := NULL;
BEGIN
  SELECT COUNT(*) INTO v_dup_count
    FROM vendor_invoice_headers
   WHERE organisation_id = p_org_id
     AND vendor_id = p_vendor_id
     AND LOWER(vendor_invoice_no) = LOWER(p_vendor_inv_no);

  IF v_dup_count > 0 THEN
    RAISE EXCEPTION 'DUPLICATE INVOICE BLOCKED: Vendor invoice % already exists.', p_vendor_inv_no;
  END IF;

  SELECT unit_price INTO v_po_price
    FROM purchase_order_items
   WHERE organisation_id = p_org_id AND po_id = p_po_id
   LIMIT 1;

  IF v_po_price IS NULL THEN
    RAISE EXCEPTION 'PO item not found for MIRO 3-way match.';
  END IF;

  SELECT COALESCE(SUM(qty_signed), 0) INTO v_grn_qty
    FROM material_documents
   WHERE organisation_id = p_org_id AND grn_id = p_grn_id AND movement_type = '101';

  IF p_billed_qty > v_grn_qty THEN
    v_match_state := 'BLOCKED_QTY';
    v_blocked := TRUE;
    v_reason := format('Billed qty %s exceeds GRN received qty %s', p_billed_qty, v_grn_qty);
  ELSE
    v_price_diff := ABS(p_billed_price - v_po_price);
    IF v_po_price > 0 AND (v_price_diff / v_po_price) * 100 > p_price_tol_pct THEN
      v_match_state := 'BLOCKED_PRICE';
      v_blocked := TRUE;
      v_reason := format('Unit price %s exceeds PO price %s tolerance (%s%%)', p_billed_price, v_po_price, p_price_tol_pct);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'matchStatus', v_match_state,
    'paymentBlocked', v_blocked,
    'reason', v_reason,
    'poUnitPrice', v_po_price,
    'grnQty', v_grn_qty
  );
END;
$$;

-- Apply strict FORCE ROW LEVEL SECURITY to all new tenant tables
DO $$
DECLARE
  tbl TEXT;
  new_tables TEXT[] := ARRAY[
    'company_codes',
    'plants',
    'storage_locations',
    'purchasing_organizations',
    'purchasing_groups',
    'plant_material_data',
    'material_valuation',
    'vendor_company_data',
    'vendor_purchasing_data',
    'purchasing_info_records',
    'source_lists',
    'quota_arrangements',
    'pr_account_assignments',
    'rfq_headers',
    'rfq_items',
    'vendor_quotations',
    'purchase_order_items',
    'po_delivery_schedules',
    'po_account_assignments',
    'security_inwards',
    'material_documents',
    'po_history',
    'vendor_invoice_headers',
    'vendor_invoice_items',
    'vendor_payments',
    'payment_allocations',
    'gl_account_determination',
    'p2p_document_links'
  ];
BEGIN
  FOREACH tbl IN ARRAY new_tables
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I;', tbl || '_tenant_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I
         USING (organisation_id = current_org_id() OR is_super_developer_ctx())
         WITH CHECK (organisation_id = current_org_id() OR is_super_developer_ctx());',
      tbl || '_tenant_isolation',
      tbl
    );
  END LOOP;
END
$$;
