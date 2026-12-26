-- ============================================================================
-- Migration 007: SAP PP / PP-PI Pharmaceutical Manufacturing Foundation
-- Additive, multi-tenant, PostgreSQL 15+ / Supabase compatible.
-- Every table enforces FORCE ROW LEVEL SECURITY scoped by organisation_id.
-- Preserves all existing tables from migrations 001–006.
-- ============================================================================

-- 1. Resources / Work Centers (SAP CRHD)
CREATE TABLE IF NOT EXISTS public.pp_work_centers (
  id                  TEXT PRIMARY KEY,
  organisation_id     TEXT NOT NULL,
  code                TEXT NOT NULL,
  name                TEXT NOT NULL,
  plant_code          TEXT NOT NULL DEFAULT 'P100',
  category            TEXT NOT NULL CHECK (category IN (
    'REACTOR', 'GRANULATION', 'DRYING', 'BLENDING', 'COMPRESSION', 'COATING', 'PACKING', 'DISPENSING', 'UTILITY'
  )),
  equipment_id        TEXT,
  capacity_per_shift  NUMERIC(18,4) NOT NULL DEFAULT 10000 CHECK (capacity_per_shift >= 0),
  capacity_uom        TEXT NOT NULL DEFAULT 'Units',
  shifts_per_day      INTEGER NOT NULL DEFAULT 2 CHECK (shifts_per_day >= 1 AND shifts_per_day <= 3),
  machine_rate_hr     NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (machine_rate_hr >= 0),
  labor_rate_hr       NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (labor_rate_hr >= 0),
  overhead_rate_hr    NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (overhead_rate_hr >= 0),
  status              TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MAINTENANCE', 'LOCKED', 'INACTIVE')),
  area_class          TEXT NOT NULL DEFAULT 'GRADE_D',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, code)
);

-- 2. BOM Headers & Items Extensions (SAP STKO / STPO)
CREATE TABLE IF NOT EXISTS public.pp_bom_headers (
  id                  TEXT PRIMARY KEY,
  organisation_id     TEXT NOT NULL,
  bom_code            TEXT NOT NULL,
  alternative         TEXT NOT NULL DEFAULT '01',
  version             TEXT NOT NULL DEFAULT '1.0',
  product_code        TEXT NOT NULL,
  product_name        TEXT NOT NULL,
  material_type       TEXT NOT NULL DEFAULT 'FERT' CHECK (material_type IN ('ROH', 'HALB', 'FERT', 'VERP')),
  base_qty            NUMERIC(18,4) NOT NULL CHECK (base_qty > 0),
  uom                 TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PENDING_APPROVAL', 'EFFECTIVE', 'SUPERSEDED', 'OBSOLETE')),
  effective_from      DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to        DATE,
  approved_by         TEXT,
  approved_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, bom_code, alternative, version)
);

CREATE TABLE IF NOT EXISTS public.pp_bom_items (
  id                  TEXT PRIMARY KEY,
  organisation_id     TEXT NOT NULL,
  bom_header_id       TEXT NOT NULL REFERENCES public.pp_bom_headers(id) ON DELETE CASCADE,
  item_no             TEXT NOT NULL,
  material_code       TEXT NOT NULL,
  material_name       TEXT NOT NULL,
  material_type       TEXT NOT NULL CHECK (material_type IN ('ROH', 'HALB', 'FERT', 'VERP')),
  qty_per_batch       NUMERIC(18,4) NOT NULL CHECK (qty_per_batch >= 0),
  uom                 TEXT NOT NULL,
  scrap_pct           NUMERIC(7,4) NOT NULL DEFAULT 0 CHECK (scrap_pct >= 0 AND scrap_pct < 100),
  is_api              BOOLEAN NOT NULL DEFAULT FALSE,
  is_co_product       BOOLEAN NOT NULL DEFAULT FALSE,
  is_by_product       BOOLEAN NOT NULL DEFAULT FALSE,
  substitute_code     TEXT,
  potency_basis       TEXT NOT NULL DEFAULT 'STANDARD_BOTH' CHECK (potency_basis IN ('STANDARD_BOTH', 'ASSAY_ONLY', 'LOD_ONLY', 'AS_IS')),
  UNIQUE (bom_header_id, item_no)
);

-- 3. Master Recipes & Ordered Phases (SAP C201 / C202 / C203)
CREATE TABLE IF NOT EXISTS public.pp_master_recipes (
  id                  TEXT PRIMARY KEY,
  organisation_id     TEXT NOT NULL,
  recipe_code         TEXT NOT NULL,
  product_code        TEXT NOT NULL,
  product_name        TEXT NOT NULL,
  version             TEXT NOT NULL DEFAULT '1.0',
  status              TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PENDING_QA', 'APPROVED', 'OBSOLETE')),
  std_batch_size      NUMERIC(18,4) NOT NULL CHECK (std_batch_size > 0),
  uom                 TEXT NOT NULL,
  effective_from      DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to        DATE,
  approved_by         TEXT,
  approved_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, recipe_code, version)
);

CREATE TABLE IF NOT EXISTS public.pp_recipe_phases (
  id                  TEXT PRIMARY KEY,
  organisation_id     TEXT NOT NULL,
  recipe_id           TEXT NOT NULL REFERENCES public.pp_master_recipes(id) ON DELETE CASCADE,
  phase_no            TEXT NOT NULL,
  phase_name          TEXT NOT NULL,
  work_center_code    TEXT NOT NULL,
  std_duration_min    NUMERIC(12,2) NOT NULL DEFAULT 60 CHECK (std_duration_min >= 0),
  std_labor_min       NUMERIC(12,2) NOT NULL DEFAULT 60 CHECK (std_labor_min >= 0),
  critical_params     JSONB NOT NULL DEFAULT '[]'::jsonb,
  ipqc_required       BOOLEAN NOT NULL DEFAULT FALSE,
  requires_qa_signoff BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (recipe_id, phase_no)
);

-- 4. Production Versions linking BOM + Master Recipe (SAP C223)
CREATE TABLE IF NOT EXISTS public.pp_production_versions (
  id                  TEXT PRIMARY KEY,
  organisation_id     TEXT NOT NULL,
  version_code        TEXT NOT NULL,
  product_code        TEXT NOT NULL,
  product_name        TEXT NOT NULL,
  bom_id              TEXT NOT NULL,
  bom_code            TEXT NOT NULL,
  bom_alternative     TEXT NOT NULL DEFAULT '01',
  recipe_id           TEXT NOT NULL,
  recipe_code         TEXT NOT NULL,
  min_lot_size        NUMERIC(18,4) NOT NULL DEFAULT 1,
  max_lot_size        NUMERIC(18,4) NOT NULL DEFAULT 1000000,
  valid_from          DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_to            DATE,
  status              TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LOCKED', 'OBSOLETE')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, product_code, version_code)
);

-- 5. Demand Forecasts / PIRs & Planned Orders (SAP MD61 / MD01 / MD11)
CREATE TABLE IF NOT EXISTS public.pp_planned_orders (
  id                        TEXT PRIMARY KEY,
  organisation_id           TEXT NOT NULL,
  planned_order_no          TEXT NOT NULL,
  product_code              TEXT NOT NULL,
  product_name              TEXT NOT NULL,
  material_type             TEXT NOT NULL DEFAULT 'FERT',
  bom_id                    TEXT NOT NULL,
  production_version_code   TEXT,
  source_type               TEXT NOT NULL CHECK (source_type IN ('PIR_FORECAST', 'MRP_SHORTAGE', 'SALES_ORDER', 'MANUAL')),
  source_ref                TEXT,
  planned_qty               NUMERIC(18,4) NOT NULL CHECK (planned_qty > 0),
  uom                       TEXT NOT NULL,
  required_date             DATE NOT NULL,
  status                    TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'FIRM', 'CONVERTED', 'CANCELLED')),
  converted_order_no        TEXT,
  shortage_pr_refs          JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by                TEXT NOT NULL,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, planned_order_no)
);

-- 6. Process Order Lifecycle Extensions & Reservations (SAP AFKO / AFPO / RESB)
CREATE TABLE IF NOT EXISTS public.pp_process_order_extensions (
  id                        TEXT PRIMARY KEY,
  organisation_id           TEXT NOT NULL,
  production_order_no       TEXT NOT NULL,
  lifecycle_status          TEXT NOT NULL CHECK (lifecycle_status IN ('CRTD', 'PREL', 'REL', 'PCNF', 'CNF', 'DLV', 'TECO', 'CLSD')),
  production_version_code   TEXT,
  recipe_code               TEXT,
  work_center_code          TEXT,
  planned_order_no          TEXT,
  quality_hold_active       BOOLEAN NOT NULL DEFAULT FALSE,
  quality_hold_reason       TEXT,
  release_checked_at        TIMESTAMPTZ,
  released_by               TEXT,
  teco_at                   TIMESTAMPTZ,
  closed_at                 TIMESTAMPTZ,
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, production_order_no)
);

CREATE TABLE IF NOT EXISTS public.pp_order_reservations (
  id                    TEXT PRIMARY KEY,
  organisation_id       TEXT NOT NULL,
  production_order_no   TEXT NOT NULL,
  item_no               TEXT NOT NULL,
  material_code         TEXT NOT NULL,
  material_name         TEXT NOT NULL,
  required_qty          NUMERIC(18,4) NOT NULL CHECK (required_qty >= 0),
  withdrawn_qty         NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (withdrawn_qty >= 0),
  uom                   TEXT NOT NULL,
  batch_number          TEXT,
  status                TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'PARTIAL', 'ISSUED', 'RETURNED')),
  UNIQUE (organisation_id, production_order_no, item_no)
);

-- 7. Production Material Requisition Notes (MRN) & Movements 311 / 261 / 262
CREATE TABLE IF NOT EXISTS public.pp_mrns (
  id                    TEXT PRIMARY KEY,
  organisation_id       TEXT NOT NULL,
  mrn_number            TEXT NOT NULL,
  production_order_no   TEXT NOT NULL,
  batch_number          TEXT NOT NULL,
  movement_type         TEXT NOT NULL CHECK (movement_type IN ('311', '261', '262')),
  potency_method        TEXT NOT NULL DEFAULT 'STANDARD_BOTH' CHECK (potency_method IN ('STANDARD_BOTH', 'ASSAY_ONLY', 'LOD_ONLY', 'AS_IS')),
  status                TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ISSUED', 'REVERSED', 'CANCELLED')),
  mat_doc_number        TEXT,
  requested_by          TEXT NOT NULL,
  issued_by             TEXT,
  issued_at             TIMESTAMPTZ,
  idempotency_key       TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, mrn_number)
);

CREATE TABLE IF NOT EXISTS public.pp_mrn_items (
  id                    TEXT PRIMARY KEY,
  organisation_id       TEXT NOT NULL,
  mrn_id                TEXT NOT NULL REFERENCES public.pp_mrns(id) ON DELETE CASCADE,
  material_code         TEXT NOT NULL,
  material_name         TEXT NOT NULL,
  batch_number          TEXT NOT NULL,
  is_api                BOOLEAN NOT NULL DEFAULT FALSE,
  standard_qty          NUMERIC(18,4) NOT NULL CHECK (standard_qty >= 0),
  potency_pct           NUMERIC(7,4) NOT NULL DEFAULT 100,
  lod_pct               NUMERIC(7,4) NOT NULL DEFAULT 0,
  adjusted_qty          NUMERIC(18,4) NOT NULL CHECK (adjusted_qty >= 0),
  issued_qty            NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (issued_qty >= 0),
  uom                   TEXT NOT NULL,
  unit_cost             NUMERIC(18,4) NOT NULL DEFAULT 0
);

-- 8. Sequential Phase Confirmations (SAP AFRU — append-only GMP record)
CREATE TABLE IF NOT EXISTS public.pp_phase_confirmations (
  id                    TEXT PRIMARY KEY,
  organisation_id       TEXT NOT NULL,
  confirmation_no       TEXT NOT NULL,
  production_order_no   TEXT NOT NULL,
  batch_number          TEXT NOT NULL,
  phase_no              TEXT NOT NULL,
  phase_name            TEXT NOT NULL,
  work_center_code      TEXT NOT NULL,
  yield_qty             NUMERIC(18,4) NOT NULL DEFAULT 0,
  scrap_qty             NUMERIC(18,4) NOT NULL DEFAULT 0,
  machine_min           NUMERIC(12,2) NOT NULL DEFAULT 0,
  labor_min             NUMERIC(12,2) NOT NULL DEFAULT 0,
  utility_kwh           NUMERIC(12,2) NOT NULL DEFAULT 0,
  observed_params       JSONB NOT NULL DEFAULT '{}'::jsonb,
  exception_override    BOOLEAN NOT NULL DEFAULT FALSE,
  exception_reason      TEXT,
  confirmed_by          TEXT NOT NULL,
  confirmed_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  esign_ref             TEXT,
  UNIQUE (organisation_id, confirmation_no)
);

-- 9. IPQC Checks (SAP QALS linkage)
CREATE TABLE IF NOT EXISTS public.pp_ipqc_checks (
  id                    TEXT PRIMARY KEY,
  organisation_id       TEXT NOT NULL,
  check_no              TEXT NOT NULL,
  production_order_no   TEXT NOT NULL,
  batch_number          TEXT NOT NULL,
  phase_no              TEXT NOT NULL,
  parameter_name        TEXT NOT NULL,
  spec_min              NUMERIC(18,4),
  spec_max              NUMERIC(18,4),
  observed_value        NUMERIC(18,4) NOT NULL,
  uom                   TEXT NOT NULL,
  is_critical           BOOLEAN NOT NULL DEFAULT FALSE,
  result                TEXT NOT NULL CHECK (result IN ('PASS', 'FAIL', 'OOS_HOLD')),
  triggered_hold        BOOLEAN NOT NULL DEFAULT FALSE,
  deviation_no          TEXT,
  inspected_by          TEXT NOT NULL,
  inspected_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, check_no)
);

-- 10. FG Handovers (append-only transfer proof from Production to Warehouse)
CREATE TABLE IF NOT EXISTS public.pp_fg_handovers (
  id                    TEXT PRIMARY KEY,
  organisation_id       TEXT NOT NULL,
  handover_no           TEXT NOT NULL,
  production_order_no   TEXT NOT NULL,
  product_code          TEXT NOT NULL,
  batch_number          TEXT NOT NULL,
  bpr_number            TEXT NOT NULL,
  bmr_number            TEXT,
  pack_size             TEXT NOT NULL,
  qty_handed_over       NUMERIC(18,4) NOT NULL CHECK (qty_handed_over > 0),
  uom                   TEXT NOT NULL,
  storage_unit_id       TEXT,
  destination_bin       TEXT NOT NULL,
  mfg_date              DATE NOT NULL,
  exp_date              DATE NOT NULL,
  mat_doc_101           TEXT NOT NULL,
  production_sign_by    TEXT NOT NULL,
  warehouse_sign_by     TEXT,
  status                TEXT NOT NULL DEFAULT 'RECEIVED_QI' CHECK (status IN ('PENDING_WM', 'RECEIVED_QI', 'RELEASED')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, handover_no)
);

-- 11. Production Costing, WIP, Variance & Settlement (SAP KGI2 / KKAX / KKS2 / KO88)
CREATE TABLE IF NOT EXISTS public.pp_order_costings (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  costing_no              TEXT NOT NULL,
  production_order_no     TEXT NOT NULL,
  planned_material_cost   NUMERIC(18,4) NOT NULL DEFAULT 0,
  actual_material_cost    NUMERIC(18,4) NOT NULL DEFAULT 0,
  planned_conversion_cost NUMERIC(18,4) NOT NULL DEFAULT 0,
  actual_machine_cost     NUMERIC(18,4) NOT NULL DEFAULT 0,
  actual_labor_cost       NUMERIC(18,4) NOT NULL DEFAULT 0,
  actual_utility_cost     NUMERIC(18,4) NOT NULL DEFAULT 0,
  actual_overhead_cost    NUMERIC(18,4) NOT NULL DEFAULT 0,
  wip_amount              NUMERIC(18,4) NOT NULL DEFAULT 0,
  total_planned_cost      NUMERIC(18,4) NOT NULL DEFAULT 0,
  total_actual_cost       NUMERIC(18,4) NOT NULL DEFAULT 0,
  variance_amount         NUMERIC(18,4) NOT NULL DEFAULT 0,
  variance_pct            NUMERIC(9,4) NOT NULL DEFAULT 0,
  settlement_doc_no       TEXT,
  gl_debit_total          NUMERIC(18,4) NOT NULL DEFAULT 0,
  gl_credit_total         NUMERIC(18,4) NOT NULL DEFAULT 0,
  status                  TEXT NOT NULL CHECK (status IN ('CALCULATED', 'SETTLED', 'CLOSED')),
  settled_by              TEXT,
  settled_at              TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, production_order_no)
);

-- 12. PP Deviations & CAPA Linkage
CREATE TABLE IF NOT EXISTS public.pp_deviations (
  id                    TEXT PRIMARY KEY,
  organisation_id       TEXT NOT NULL,
  deviation_no          TEXT NOT NULL,
  production_order_no   TEXT NOT NULL,
  batch_number          TEXT NOT NULL,
  phase_no              TEXT,
  severity              TEXT NOT NULL CHECK (severity IN ('MINOR', 'MAJOR', 'CRITICAL')),
  title                 TEXT NOT NULL,
  description           TEXT NOT NULL,
  root_cause            TEXT,
  capa_ref              TEXT,
  status                TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'INVESTIGATING', 'PENDING_QA', 'CLOSED')),
  reported_by           TEXT NOT NULL,
  qa_approved_by        TEXT,
  qa_approved_at        TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, deviation_no)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_pp_planned_orders_org_status ON public.pp_planned_orders (organisation_id, status);
CREATE INDEX IF NOT EXISTS idx_pp_mrns_org_order ON public.pp_mrns (organisation_id, production_order_no);
CREATE INDEX IF NOT EXISTS idx_pp_phase_conf_org_order ON public.pp_phase_confirmations (organisation_id, production_order_no, phase_no);
CREATE INDEX IF NOT EXISTS idx_pp_ipqc_org_batch ON public.pp_ipqc_checks (organisation_id, batch_number);
CREATE INDEX IF NOT EXISTS idx_pp_handovers_org_order ON public.pp_fg_handovers (organisation_id, production_order_no);
CREATE INDEX IF NOT EXISTS idx_pp_deviations_org_status ON public.pp_deviations (organisation_id, status);

-- Force Row Level Security on every PP-PI table
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'pp_work_centers', 'pp_bom_headers', 'pp_bom_items', 'pp_master_recipes', 'pp_recipe_phases',
    'pp_production_versions', 'pp_planned_orders', 'pp_process_order_extensions', 'pp_order_reservations',
    'pp_mrns', 'pp_mrn_items', 'pp_phase_confirmations', 'pp_ipqc_checks', 'pp_fg_handovers',
    'pp_order_costings', 'pp_deviations'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS pp_tenant_isolation ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY pp_tenant_isolation ON public.%I USING (organisation_id = current_setting(''app.current_org_id'', true)) WITH CHECK (organisation_id = current_setting(''app.current_org_id'', true));',
      tbl
    );
  END LOOP;
END $$;
