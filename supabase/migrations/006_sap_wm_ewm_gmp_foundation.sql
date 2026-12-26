-- ============================================================================
-- Migration 006: SAP WM / EWM Inspired Pharmaceutical GMP Warehouse Foundation
-- Additive, idempotent PostgreSQL 15+ / Supabase migration
-- Maps to SAP WM concepts (LQUA, LAGP, LTAK, LTAP, LTBK/LTBP, LEIN, CDHDR/CDPOS)
-- and flexible EWM Warehouse Task / Warehouse Order execution.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Warehouse Numbers & Hierarchy
CREATE TABLE IF NOT EXISTS warehouse_numbers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  warehouse_code TEXT NOT NULL,
  warehouse_name TEXT NOT NULL,
  plant_code TEXT NOT NULL DEFAULT '1000',
  storage_location_code TEXT NOT NULL DEFAULT 'RM01',
  workflow_mode TEXT NOT NULL DEFAULT 'HYBRID_WM_EWM' CHECK (workflow_mode IN ('TRANSFER_ORDER', 'EWM_TASK', 'HYBRID_WM_EWM')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, warehouse_code)
);

CREATE TABLE IF NOT EXISTS storage_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  warehouse_code TEXT NOT NULL,
  code TEXT NOT NULL, -- 902, Q01, S01, RM1, PM1, DSP, DSP-IN, PSA, REJ, 916, 999
  name TEXT NOT NULL,
  gmp_class TEXT NOT NULL DEFAULT 'CONTROLLED',
  allowed_qc_statuses TEXT[] NOT NULL DEFAULT ARRAY['UNRESTRICTED_USE'],
  temp_min_c NUMERIC(8,2) NOT NULL DEFAULT 15,
  temp_max_c NUMERIC(8,2) NOT NULL DEFAULT 25,
  rh_min_pct NUMERIC(8,2) NOT NULL DEFAULT 30,
  rh_max_pct NUMERIC(8,2) NOT NULL DEFAULT 65,
  hazmat_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  putaway_strategy TEXT NOT NULL DEFAULT 'NEXT_EMPTY_BIN',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, warehouse_code, code)
);

CREATE TABLE IF NOT EXISTS storage_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  warehouse_code TEXT NOT NULL,
  storage_type_code TEXT NOT NULL,
  section_code TEXT NOT NULL,
  section_name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (organisation_id, warehouse_code, storage_type_code, section_code)
);

-- 2. Storage Bins (LAGP)
CREATE TABLE IF NOT EXISTS storage_bins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  warehouse_code TEXT NOT NULL,
  storage_type_code TEXT NOT NULL,
  section_code TEXT NOT NULL DEFAULT 'SEC-A',
  bin_code TEXT NOT NULL,
  aisle TEXT NOT NULL DEFAULT 'A',
  rack TEXT NOT NULL DEFAULT 'R1',
  level_no TEXT NOT NULL DEFAULT 'L1',
  position_no TEXT NOT NULL DEFAULT '01',
  max_weight_kg NUMERIC(18,4) NOT NULL DEFAULT 1000,
  max_volume_cbm NUMERIC(18,4) NOT NULL DEFAULT 4,
  max_pallets INTEGER NOT NULL DEFAULT 2,
  occupied_weight_kg NUMERIC(18,4) NOT NULL DEFAULT 0,
  occupied_volume_cbm NUMERIC(18,4) NOT NULL DEFAULT 0,
  occupied_pallets INTEGER NOT NULL DEFAULT 0,
  putaway_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  picking_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  inventory_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  block_reason TEXT,
  min_stock_qty NUMERIC(18,4) DEFAULT 0,
  max_stock_qty NUMERIC(18,4) DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, warehouse_code, bin_code)
);

CREATE INDEX IF NOT EXISTS idx_storage_bins_org_type ON storage_bins (organisation_id, storage_type_code);

-- 3. Storage Units / Pallets / Drums (LEIN)
CREATE TABLE IF NOT EXISTS storage_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  lenum TEXT NOT NULL, -- Unique SU / Pallet / Drum Barcode
  parent_lenum TEXT, -- Parent container for partial drum genealogy
  warehouse_code TEXT NOT NULL,
  storage_type_code TEXT NOT NULL,
  bin_code TEXT NOT NULL,
  material_code TEXT NOT NULL,
  material_name TEXT NOT NULL,
  batch_number TEXT NOT NULL,
  vendor_batch TEXT,
  container_type TEXT NOT NULL DEFAULT 'DRUM' CHECK (container_type IN ('PALLET', 'DRUM', 'FIBC', 'CARTON', 'PARTIAL_DRUM')),
  gross_weight_kg NUMERIC(18,4) NOT NULL DEFAULT 0,
  tare_weight_kg NUMERIC(18,4) NOT NULL DEFAULT 0,
  net_weight_kg NUMERIC(18,4) NOT NULL DEFAULT 0,
  uom TEXT NOT NULL DEFAULT 'KG',
  qc_status TEXT NOT NULL DEFAULT 'QUALITY_HOLD',
  is_sealed BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'IN_PROCESS', 'EMPTY', 'QUARANTINED', 'RECALLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, lenum)
);

CREATE INDEX IF NOT EXISTS idx_storage_units_org_batch ON storage_units (organisation_id, batch_number);

-- 4. Quants (LQUA)
CREATE TABLE IF NOT EXISTS warehouse_quants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  warehouse_code TEXT NOT NULL,
  storage_type_code TEXT NOT NULL,
  bin_code TEXT NOT NULL,
  material_code TEXT NOT NULL,
  batch_number TEXT NOT NULL,
  lenum TEXT,
  stock_category TEXT NOT NULL DEFAULT 'QUALITY_INSPECTION',
  available_qty NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (available_qty >= 0),
  allocated_qty NUMERIC(18,4) NOT NULL DEFAULT 0 CHECK (allocated_qty >= 0),
  uom TEXT NOT NULL DEFAULT 'KG',
  expiry_date DATE,
  retest_date DATE,
  grn_date DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, warehouse_code, bin_code, material_code, batch_number, COALESCE(lenum, ''))
);

-- 5. Unified WM Transfer Orders & EWM Warehouse Tasks (LTAK/LTAP + /SCWM/ORDIM_O)
CREATE TABLE IF NOT EXISTS warehouse_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  task_no TEXT NOT NULL, -- TO-YYYY-XXXXX or WT-YYYY-XXXXX
  warehouse_order_no TEXT, -- WO-YYYY-XXXXX for EWM grouping
  doc_mode TEXT NOT NULL CHECK (doc_mode IN ('TRANSFER_ORDER', 'WAREHOUSE_TASK')),
  task_type TEXT NOT NULL CHECK (task_type IN ('PUTAWAY', 'PICKING', 'BIN_TO_BIN', 'REPLENISHMENT', 'PARTIAL_DRUM_RETURN', 'DISPENSING_STAGE', 'PHYSICAL_INVENTORY', 'RECALL_QUARANTINE')),
  reference_doc TEXT,
  material_code TEXT NOT NULL,
  material_name TEXT NOT NULL,
  batch_number TEXT NOT NULL,
  lenum TEXT,
  source_storage_type TEXT NOT NULL,
  source_bin_code TEXT NOT NULL,
  dest_storage_type TEXT NOT NULL,
  dest_bin_code TEXT NOT NULL,
  qty NUMERIC(18,4) NOT NULL CHECK (qty > 0),
  uom TEXT NOT NULL DEFAULT 'KG',
  weight_kg NUMERIC(18,4) NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'CRITICAL')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'CONFIRMED', 'CANCELLED', 'EXCEPTION')),
  assigned_to TEXT,
  idempotency_key TEXT,
  confirmed_by TEXT,
  confirmed_at TIMESTAMPTZ,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, task_no)
);

CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_org_status ON warehouse_tasks (organisation_id, status);

-- 6. Dispensing Booths & Mandatory Line Clearance
CREATE TABLE IF NOT EXISTS dispensing_booths (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  booth_code TEXT NOT NULL,
  booth_name TEXT NOT NULL,
  warehouse_code TEXT NOT NULL,
  temp_min_c NUMERIC(8,2) NOT NULL DEFAULT 18,
  temp_max_c NUMERIC(8,2) NOT NULL DEFAULT 24,
  rh_min_pct NUMERIC(8,2) NOT NULL DEFAULT 35,
  rh_max_pct NUMERIC(8,2) NOT NULL DEFAULT 55,
  rlaf_status TEXT NOT NULL DEFAULT 'OK',
  cleaning_status TEXT NOT NULL DEFAULT 'CLEANED',
  calibration_status TEXT NOT NULL DEFAULT 'VALID',
  previous_material TEXT,
  current_material TEXT,
  current_process_order TEXT,
  line_clearance_status TEXT NOT NULL DEFAULT 'PENDING',
  status TEXT NOT NULL DEFAULT 'AVAILABLE',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, booth_code)
);

CREATE TABLE IF NOT EXISTS booth_line_clearances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  booth_code TEXT NOT NULL,
  process_order_no TEXT NOT NULL,
  previous_material_cleared BOOLEAN NOT NULL,
  equipment_cleaned BOOLEAN NOT NULL,
  env_within_limits BOOLEAN NOT NULL,
  balance_calibrated BOOLEAN NOT NULL,
  operator_name TEXT NOT NULL,
  supervisor_name TEXT,
  temp_c NUMERIC(8,2),
  rh_pct NUMERIC(8,2),
  status TEXT NOT NULL CHECK (status IN ('CLEARED', 'BLOCKED')),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Partial Drum Parent-Child Genealogy
CREATE TABLE IF NOT EXISTS partial_drum_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  parent_lenum TEXT NOT NULL,
  child_lenum TEXT NOT NULL,
  material_code TEXT NOT NULL,
  batch_number TEXT NOT NULL,
  issued_qty NUMERIC(18,4) NOT NULL,
  remaining_qty NUMERIC(18,4) NOT NULL CHECK (remaining_qty >= 0),
  uom TEXT NOT NULL DEFAULT 'KG',
  resealed BOOLEAN NOT NULL DEFAULT TRUE,
  container_condition TEXT NOT NULL DEFAULT 'GOOD',
  return_bin_code TEXT NOT NULL,
  return_task_no TEXT,
  actor_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, child_lenum)
);

-- 8. Temperature / RH Environmental Readings & Excursions
CREATE TABLE IF NOT EXISTS temp_rh_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  storage_type_code TEXT NOT NULL,
  temp_c NUMERIC(8,2) NOT NULL,
  rh_pct NUMERIC(8,2) NOT NULL,
  is_excursion BOOLEAN NOT NULL DEFAULT FALSE,
  excursion_detail TEXT,
  hold_applied BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_by TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Batch Recall & Disposition
CREATE TABLE IF NOT EXISTS batch_recall_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  recall_no TEXT NOT NULL,
  material_code TEXT NOT NULL,
  batch_number TEXT NOT NULL,
  reason TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('CLASS_I', 'CLASS_II', 'CLASS_III')),
  status TEXT NOT NULL DEFAULT 'ACTIVE_HOLD',
  blocked_batches INTEGER NOT NULL DEFAULT 0,
  blocked_qty NUMERIC(18,4) NOT NULL DEFAULT 0,
  initiated_by TEXT NOT NULL,
  signature_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, recall_no)
);

-- 10. Server-Verified Cryptographic Electronic Signatures (Append-Only)
CREATE TABLE IF NOT EXISTS electronic_signatures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signature_id TEXT NOT NULL UNIQUE,
  organisation_id TEXT NOT NULL,
  module_key TEXT NOT NULL,
  record_id TEXT NOT NULL,
  record_ref TEXT NOT NULL,
  meaning TEXT NOT NULL,
  reason TEXT,
  signer_user_id TEXT NOT NULL,
  signer_name TEXT NOT NULL,
  signer_role TEXT NOT NULL,
  document_hash_sha256 TEXT NOT NULL,
  signature_digest TEXT NOT NULL,
  signing_key_ref TEXT NOT NULL,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. WM Exception Events
CREATE TABLE IF NOT EXISTS wm_exception_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id TEXT NOT NULL,
  exception_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('HIGH', 'MEDIUM', 'LOW')),
  reference_doc TEXT NOT NULL,
  material_code TEXT,
  batch_number TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable & Enforce Strict Row Level Security on all new WM/EWM tables
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'warehouse_numbers',
    'storage_types',
    'storage_sections',
    'storage_bins',
    'storage_units',
    'warehouse_quants',
    'warehouse_tasks',
    'dispensing_booths',
    'booth_line_clearances',
    'partial_drum_records',
    'temp_rh_logs',
    'batch_recall_records',
    'electronic_signatures',
    'wm_exception_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I_tenant_iso ON %I', t, t);
    EXECUTE format(
      'CREATE POLICY %I_tenant_iso ON %I USING (organisation_id = current_setting(''app.current_org_id'', true)) WITH CHECK (organisation_id = current_setting(''app.current_org_id'', true))',
      t, t
    );
  END LOOP;
END $$;

-- Atomic confirmation function for Warehouse Tasks (for live PostgreSQL execution)
CREATE OR REPLACE FUNCTION confirm_warehouse_task_atomic(
  p_org_id TEXT,
  p_task_id UUID,
  p_actor_name TEXT
) RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_task warehouse_tasks%ROWTYPE;
  v_dest storage_bins%ROWTYPE;
  v_src storage_bins%ROWTYPE;
BEGIN
  SELECT * INTO v_task FROM warehouse_tasks
   WHERE id = p_task_id AND organisation_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Warehouse task not found';
  END IF;
  IF v_task.status = 'CONFIRMED' THEN
    RETURN jsonb_build_object('ok', true, 'replayed', true, 'taskNo', v_task.task_no);
  END IF;

  SELECT * INTO v_dest FROM storage_bins
   WHERE organisation_id = p_org_id AND warehouse_code = v_task.warehouse_code AND bin_code = v_task.dest_bin_code FOR UPDATE;
  IF FOUND AND v_dest.putaway_blocked THEN
    RAISE EXCEPTION 'Destination bin % is blocked for putaway', v_task.dest_bin_code;
  END IF;
  IF FOUND AND (v_dest.occupied_weight_kg + v_task.weight_kg) > v_dest.max_weight_kg THEN
    RAISE EXCEPTION 'Destination bin % exceeds weight capacity', v_task.dest_bin_code;
  END IF;

  UPDATE storage_bins
     SET occupied_weight_kg = GREATEST(0, occupied_weight_kg - v_task.weight_kg),
         updated_at = NOW()
   WHERE organisation_id = p_org_id AND bin_code = v_task.source_bin_code;

  UPDATE storage_bins
     SET occupied_weight_kg = occupied_weight_kg + v_task.weight_kg,
         updated_at = NOW()
   WHERE organisation_id = p_org_id AND bin_code = v_task.dest_bin_code;

  UPDATE warehouse_tasks
     SET status = 'CONFIRMED', confirmed_by = p_actor_name, confirmed_at = NOW()
   WHERE id = v_task.id;

  RETURN jsonb_build_object('ok', true, 'taskNo', v_task.task_no, 'status', 'CONFIRMED');
END;
$$;
