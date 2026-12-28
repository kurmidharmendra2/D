-- ============================================================================
-- Migration 013: VIVA-ProE | Drug Testing, Toxicology & TDM Laboratory Module
-- Database: Supabase PostgreSQL 15+
--
-- Strictly additive and non-destructive:
--   * Never drops, truncates, or modifies existing ERP tables or data.
--   * Creates all 16 relational viva_* tables with organisation_id tenant scope,
--     foreign keys, uniqueness constraints (duplicate prevention), indexes,
--     Row-Level Security locked to server DB role, and immutable audit triggers.
-- ============================================================================

-- 1. Analyzers & Instrument Master
CREATE TABLE IF NOT EXISTS public.viva_analyzers (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  equipment_id             TEXT NOT NULL,
  equipment_name           TEXT NOT NULL,
  manufacturer             TEXT NOT NULL,
  model                    TEXT NOT NULL,
  serial_number            TEXT,
  asset_number             TEXT,
  location                 TEXT,
  laboratory               TEXT,
  department               TEXT,
  installation_date        DATE,
  qualification_status     TEXT NOT NULL DEFAULT 'NOT_QUALIFIED',
  software_version         TEXT,
  connectivity_status      TEXT NOT NULL DEFAULT 'DISCONNECTED',
  last_maintenance_date    DATE,
  next_maintenance_date    DATE,
  calibration_status       TEXT NOT NULL DEFAULT 'DUE',
  service_provider         TEXT,
  sample_positions         INTEGER,
  auxiliary_positions      INTEGER,
  open_channels            INTEGER,
  channel_mapping          JSONB NOT NULL DEFAULT '[]'::jsonb,
  workflow_logs            JSONB NOT NULL DEFAULT '[]'::jsonb,
  linked_sap_pm_id         TEXT,
  status                   TEXT NOT NULL DEFAULT 'OFFLINE',
  created_by               TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, equipment_id)
);
CREATE INDEX IF NOT EXISTS idx_viva_analyzers_org ON public.viva_analyzers (organisation_id);

-- 2. Assay Master Management
CREATE TABLE IF NOT EXISTS public.viva_assay_master (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  assay_code               TEXT NOT NULL,
  assay_name               TEXT NOT NULL,
  category                 TEXT NOT NULL,
  testing_purpose          TEXT NOT NULL DEFAULT 'SCREENING',
  availability_status      TEXT NOT NULL DEFAULT 'DRAFT',
  manufacturer             TEXT,
  approved_reagent_code    TEXT,
  compatible_models        JSONB NOT NULL DEFAULT '[]'::jsonb,
  specimen_type            TEXT,
  methodology              TEXT,
  units                    TEXT,
  cutoff_value             NUMERIC(18, 6),
  cutoff_operator          TEXT,
  reference_low            NUMERIC(18, 6),
  reference_high           NUMERIC(18, 6),
  decision_limit_note      TEXT,
  calibration_interval_hrs INTEGER,
  qc_required              BOOLEAN NOT NULL DEFAULT TRUE,
  qc_levels_required       INTEGER,
  qc_mean                  NUMERIC(18, 6),
  qc_sd                    NUMERIC(18, 6),
  westgard_rules           JSONB NOT NULL DEFAULT '[]'::jsonb,
  validation_status        TEXT NOT NULL DEFAULT 'NOT_VALIDATED',
  effective_date           DATE,
  revision                 INTEGER NOT NULL DEFAULT 1,
  revision_history         JSONB NOT NULL DEFAULT '[]'::jsonb,
  edms_sop_ref             TEXT,
  is_reference_template    BOOLEAN NOT NULL DEFAULT FALSE,
  created_by               TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, assay_code, revision)
);
CREATE INDEX IF NOT EXISTS idx_viva_assay_org_cat ON public.viva_assay_master (organisation_id, category);

-- 3. Sample Registration
CREATE TABLE IF NOT EXISTS public.viva_sample_registration (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  sample_id                TEXT NOT NULL,
  barcode                  TEXT NOT NULL,
  subject_id               TEXT NOT NULL,
  subject_name             TEXT NOT NULL,
  is_pseudonymous          BOOLEAN NOT NULL DEFAULT FALSE,
  date_of_birth            DATE,
  gender                   TEXT,
  ordering_organisation    TEXT,
  requesting_department    TEXT,
  requesting_physician     TEXT,
  laboratory               TEXT,
  collection_at            TIMESTAMPTZ NOT NULL,
  received_at              TIMESTAMPTZ,
  specimen_type            TEXT NOT NULL,
  collection_location      TEXT,
  container_type           TEXT,
  priority                 TEXT NOT NULL DEFAULT 'ROUTINE',
  sample_condition         TEXT,
  chain_of_custody_status  TEXT NOT NULL DEFAULT 'INITIATED',
  consent_reference        TEXT,
  special_instructions     TEXT,
  accession_status         TEXT NOT NULL DEFAULT 'REGISTERED',
  rejection_reason         TEXT,
  storage_location         TEXT,
  retention_until          DATE,
  disposal_status          TEXT NOT NULL DEFAULT 'RETAINED',
  disposal_approved_by     TEXT,
  disposal_approved_at     TIMESTAMPTZ,
  parent_sample_id         TEXT,
  linked_lims_lot_ref      TEXT,
  created_by               TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, sample_id),
  UNIQUE (organisation_id, barcode)
);
CREATE INDEX IF NOT EXISTS idx_viva_sample_org_status ON public.viva_sample_registration (organisation_id, accession_status);
CREATE INDEX IF NOT EXISTS idx_viva_sample_subject ON public.viva_sample_registration (organisation_id, subject_id);

-- 4. Specimen Tracking (Chain of Custody, Transfers, Aliquots, Storage, Disposal)
CREATE TABLE IF NOT EXISTS public.viva_specimen_tracking (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  sample_pk                TEXT NOT NULL REFERENCES public.viva_sample_registration(id) ON DELETE RESTRICT,
  sample_id                TEXT NOT NULL,
  event_type               TEXT NOT NULL,
  from_location            TEXT,
  to_location              TEXT,
  aliquot_code             TEXT,
  condition_note           TEXT,
  custody_actor_id         TEXT NOT NULL,
  custody_actor_name       TEXT NOT NULL,
  signature_ref            TEXT,
  event_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata                 JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_viva_tracking_sample ON public.viva_specimen_tracking (organisation_id, sample_pk);

-- 5. Test Requests
CREATE TABLE IF NOT EXISTS public.viva_test_requests (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  request_number           TEXT NOT NULL,
  sample_pk                TEXT NOT NULL REFERENCES public.viva_sample_registration(id) ON DELETE RESTRICT,
  sample_id                TEXT NOT NULL,
  assay_pk                 TEXT NOT NULL REFERENCES public.viva_assay_master(id) ON DELETE RESTRICT,
  assay_code               TEXT NOT NULL,
  category                 TEXT NOT NULL,
  priority                 TEXT NOT NULL DEFAULT 'ROUTINE',
  status                   TEXT NOT NULL DEFAULT 'PENDING',
  requested_by             TEXT,
  requested_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes                    TEXT,
  UNIQUE (organisation_id, request_number)
);
CREATE INDEX IF NOT EXISTS idx_viva_req_org_status ON public.viva_test_requests (organisation_id, status);

-- 6. Reagent Lots (SAP MM Integrated)
CREATE TABLE IF NOT EXISTS public.viva_reagent_lots (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  reagent_code             TEXT NOT NULL,
  manufacturer             TEXT NOT NULL,
  product_name             TEXT NOT NULL,
  lot_number               TEXT NOT NULL,
  batch_number             TEXT,
  expiry_date              DATE NOT NULL,
  received_qty             NUMERIC(18, 4) NOT NULL,
  available_qty            NUMERIC(18, 4) NOT NULL,
  unit                     TEXT NOT NULL DEFAULT 'mL',
  storage_condition        TEXT,
  temp_requirement         TEXT,
  onboard_status           TEXT NOT NULL DEFAULT 'IN_STORAGE',
  opened_date              DATE,
  in_use_stability_days    INTEGER,
  min_stock                NUMERIC(18, 4) NOT NULL DEFAULT 0,
  reorder_level            NUMERIC(18, 4) NOT NULL DEFAULT 0,
  supplier                 TEXT,
  po_reference             TEXT,
  grn_reference            TEXT,
  coa_reference            TEXT,
  qa_release_status        TEXT NOT NULL DEFAULT 'QUARANTINED',
  released_by              TEXT,
  released_at              TIMESTAMPTZ,
  exception_note           TEXT,
  created_by               TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, reagent_code, lot_number)
);
CREATE INDEX IF NOT EXISTS idx_viva_reagent_org_exp ON public.viva_reagent_lots (organisation_id, expiry_date);

-- 7. Reagent Consumption & Traceability
CREATE TABLE IF NOT EXISTS public.viva_reagent_consumption (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  reagent_lot_pk           TEXT NOT NULL REFERENCES public.viva_reagent_lots(id) ON DELETE RESTRICT,
  reagent_code             TEXT NOT NULL,
  lot_number               TEXT NOT NULL,
  movement_type            TEXT NOT NULL,
  quantity                 NUMERIC(18, 4) NOT NULL,
  unit                     TEXT NOT NULL,
  sample_id                TEXT,
  assay_code               TEXT,
  analyzer_id              TEXT,
  exception_approved_by    TEXT,
  reason                   TEXT,
  recorded_by              TEXT NOT NULL,
  recorded_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_viva_reagent_cons_org ON public.viva_reagent_consumption (organisation_id, reagent_lot_pk);

-- 8. Calibration Management
CREATE TABLE IF NOT EXISTS public.viva_calibrations (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  calibration_number       TEXT NOT NULL,
  assay_pk                 TEXT NOT NULL REFERENCES public.viva_assay_master(id) ON DELETE RESTRICT,
  assay_code               TEXT NOT NULL,
  analyzer_pk              TEXT NOT NULL REFERENCES public.viva_analyzers(id) ON DELETE RESTRICT,
  equipment_id             TEXT NOT NULL,
  calibrator_lot           TEXT NOT NULL,
  calibrator_expiry        DATE,
  reagent_lot_pk           TEXT REFERENCES public.viva_reagent_lots(id) ON DELETE RESTRICT,
  status                   TEXT NOT NULL DEFAULT 'REQUESTED',
  instrument_source_ref    TEXT,
  result_summary           TEXT,
  raw_points               JSONB NOT NULL DEFAULT '[]'::jsonb,
  executed_by              TEXT,
  executed_at              TIMESTAMPTZ,
  valid_until              TIMESTAMPTZ,
  approved_by_user_id      TEXT,
  approved_by_name         TEXT,
  approved_at              TIMESTAMPTZ,
  signature_ref            TEXT,
  rejection_reason         TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, calibration_number)
);
CREATE INDEX IF NOT EXISTS idx_viva_cal_org_assay ON public.viva_calibrations (organisation_id, assay_pk, analyzer_pk);

-- 9. Quality Control Runs (Westgard / Levy-Jennings)
CREATE TABLE IF NOT EXISTS public.viva_qc_runs (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  qc_run_number            TEXT NOT NULL,
  qc_material_name         TEXT NOT NULL,
  qc_lot_number            TEXT NOT NULL,
  qc_level                 TEXT NOT NULL,
  assay_pk                 TEXT NOT NULL REFERENCES public.viva_assay_master(id) ON DELETE RESTRICT,
  assay_code               TEXT NOT NULL,
  analyzer_pk              TEXT NOT NULL REFERENCES public.viva_analyzers(id) ON DELETE RESTRICT,
  equipment_id             TEXT NOT NULL,
  reagent_lot_pk           TEXT REFERENCES public.viva_reagent_lots(id) ON DELETE RESTRICT,
  measured_value           NUMERIC(18, 6) NOT NULL,
  units                    TEXT,
  configured_mean          NUMERIC(18, 6),
  configured_sd            NUMERIC(18, 6),
  z_score                  NUMERIC(12, 4),
  westgard_flags           JSONB NOT NULL DEFAULT '[]'::jsonb,
  evaluation_status        TEXT NOT NULL DEFAULT 'PENDING_CONFIG',
  approval_status          TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  investigation_note       TEXT,
  linked_deviation_ref     TEXT,
  linked_capa_ref          TEXT,
  recorded_by_user_id      TEXT NOT NULL,
  recorded_by_name         TEXT NOT NULL,
  recorded_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_by_user_id      TEXT,
  approved_by_name         TEXT,
  approved_at              TIMESTAMPTZ,
  signature_ref            TEXT,
  UNIQUE (organisation_id, qc_run_number)
);
CREATE INDEX IF NOT EXISTS idx_viva_qc_org_assay ON public.viva_qc_runs (organisation_id, assay_pk, recorded_at DESC);

-- 10. Sample Processing Queue
CREATE TABLE IF NOT EXISTS public.viva_processing_queue (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  queue_number             TEXT NOT NULL,
  test_request_pk          TEXT NOT NULL REFERENCES public.viva_test_requests(id) ON DELETE RESTRICT,
  sample_pk                TEXT NOT NULL REFERENCES public.viva_sample_registration(id) ON DELETE RESTRICT,
  sample_id                TEXT NOT NULL,
  assay_pk                 TEXT NOT NULL REFERENCES public.viva_assay_master(id) ON DELETE RESTRICT,
  assay_code               TEXT NOT NULL,
  analyzer_pk              TEXT REFERENCES public.viva_analyzers(id) ON DELETE RESTRICT,
  reagent_lot_pk           TEXT REFERENCES public.viva_reagent_lots(id) ON DELETE RESTRICT,
  calibration_pk           TEXT REFERENCES public.viva_calibrations(id) ON DELETE RESTRICT,
  qc_run_pk                TEXT REFERENCES public.viva_qc_runs(id) ON DELETE RESTRICT,
  priority                 TEXT NOT NULL DEFAULT 'ROUTINE',
  position_slot            TEXT,
  dilution_factor          NUMERIC(12, 4),
  attempt_number           INTEGER NOT NULL DEFAULT 1,
  reagent_check_status     TEXT NOT NULL DEFAULT 'PENDING',
  calibration_check_status TEXT NOT NULL DEFAULT 'PENDING',
  qc_check_status          TEXT NOT NULL DEFAULT 'PENDING',
  status                   TEXT NOT NULL DEFAULT 'QUEUED',
  hold_reason              TEXT,
  instrument_error         TEXT,
  started_at               TIMESTAMPTZ,
  completed_at             TIMESTAMPTZ,
  created_by               TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, queue_number)
);
CREATE INDEX IF NOT EXISTS idx_viva_queue_org_status ON public.viva_processing_queue (organisation_id, status, priority);

-- 11. Instrument Connectivity Messages (HL7 / ASTM / File Import)
CREATE TABLE IF NOT EXISTS public.viva_instrument_messages (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  message_id               TEXT NOT NULL,
  message_hash             TEXT NOT NULL,
  protocol                 TEXT NOT NULL,
  analyzer_pk              TEXT REFERENCES public.viva_analyzers(id) ON DELETE RESTRICT,
  source_instrument_id     TEXT NOT NULL,
  instrument_sample_id     TEXT,
  raw_payload              TEXT NOT NULL,
  parsed_records           JSONB NOT NULL DEFAULT '[]'::jsonb,
  status                   TEXT NOT NULL DEFAULT 'RECEIVED',
  validation_errors        JSONB NOT NULL DEFAULT '[]'::jsonb,
  ack_code                 TEXT,
  retry_count              INTEGER NOT NULL DEFAULT 0,
  imported_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at             TIMESTAMPTZ,
  UNIQUE (organisation_id, message_hash)
);
CREATE INDEX IF NOT EXISTS idx_viva_msg_org_status ON public.viva_instrument_messages (organisation_id, status);

-- 12. Test Results (Version-Preserving)
CREATE TABLE IF NOT EXISTS public.viva_test_results (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  result_number            TEXT NOT NULL,
  sample_pk                TEXT NOT NULL REFERENCES public.viva_sample_registration(id) ON DELETE RESTRICT,
  sample_id                TEXT NOT NULL,
  subject_id               TEXT NOT NULL,
  test_request_pk          TEXT REFERENCES public.viva_test_requests(id) ON DELETE RESTRICT,
  assay_pk                 TEXT NOT NULL REFERENCES public.viva_assay_master(id) ON DELETE RESTRICT,
  assay_code               TEXT NOT NULL,
  assay_name               TEXT NOT NULL,
  category                 TEXT NOT NULL,
  testing_purpose          TEXT NOT NULL DEFAULT 'SCREENING',
  result_value             TEXT NOT NULL,
  numeric_value            NUMERIC(18, 6),
  units                    TEXT,
  cutoff_applied           NUMERIC(18, 6),
  interpretation           TEXT,
  flags                    JSONB NOT NULL DEFAULT '[]'::jsonb,
  analyzer_pk              TEXT REFERENCES public.viva_analyzers(id) ON DELETE RESTRICT,
  equipment_id             TEXT,
  reagent_lot_pk           TEXT REFERENCES public.viva_reagent_lots(id) ON DELETE RESTRICT,
  reagent_lot_number       TEXT,
  calibration_pk           TEXT REFERENCES public.viva_calibrations(id) ON DELETE RESTRICT,
  qc_run_pk                TEXT REFERENCES public.viva_qc_runs(id) ON DELETE RESTRICT,
  source_message_pk        TEXT REFERENCES public.viva_instrument_messages(id) ON DELETE RESTRICT,
  entry_mode               TEXT NOT NULL DEFAULT 'MANUAL_CONTROLLED',
  dilution_factor          NUMERIC(12, 4),
  revision                 INTEGER NOT NULL DEFAULT 1,
  previous_versions        JSONB NOT NULL DEFAULT '[]'::jsonb,
  status                   TEXT NOT NULL DEFAULT 'PENDING',
  operator_user_id         TEXT NOT NULL,
  operator_name            TEXT NOT NULL,
  processed_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  technical_reviewer_id    TEXT,
  technical_reviewer_name  TEXT,
  technical_reviewed_at    TIMESTAMPTZ,
  approved_by_user_id      TEXT,
  approved_by_name         TEXT,
  approved_at              TIMESTAMPTZ,
  signature_ref            TEXT,
  correction_reason        TEXT,
  UNIQUE (organisation_id, result_number)
);
CREATE INDEX IF NOT EXISTS idx_viva_res_org_sample ON public.viva_test_results (organisation_id, sample_pk);
CREATE INDEX IF NOT EXISTS idx_viva_res_org_status ON public.viva_test_results (organisation_id, status);

-- 13. Result Reviews & Approval History
CREATE TABLE IF NOT EXISTS public.viva_result_reviews (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  result_pk                TEXT NOT NULL REFERENCES public.viva_test_results(id) ON DELETE RESTRICT,
  stage                    TEXT NOT NULL,
  decision                 TEXT NOT NULL,
  reviewer_user_id         TEXT NOT NULL,
  reviewer_name            TEXT NOT NULL,
  reviewer_role            TEXT NOT NULL,
  remarks                  TEXT,
  password_reverified      BOOLEAN NOT NULL DEFAULT FALSE,
  signature_ref            TEXT,
  reviewed_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_viva_reviews_result ON public.viva_result_reviews (organisation_id, result_pk);

-- 14. Laboratory Reports
CREATE TABLE IF NOT EXISTS public.viva_reports (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  report_number            TEXT NOT NULL,
  sample_pk                TEXT NOT NULL REFERENCES public.viva_sample_registration(id) ON DELETE RESTRICT,
  sample_id                TEXT NOT NULL,
  revision                 INTEGER NOT NULL DEFAULT 1,
  result_ids               JSONB NOT NULL DEFAULT '[]'::jsonb,
  contains_screening       BOOLEAN NOT NULL DEFAULT FALSE,
  contains_confirmatory    BOOLEAN NOT NULL DEFAULT FALSE,
  verification_hash        TEXT NOT NULL,
  authorized_reviewer_name TEXT NOT NULL,
  signature_ref            TEXT,
  edms_doc_ref             TEXT,
  generated_by             TEXT NOT NULL,
  generated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, report_number, revision)
);
CREATE INDEX IF NOT EXISTS idx_viva_reports_org ON public.viva_reports (organisation_id, sample_pk);

-- 15. Instrument Maintenance Logs
CREATE TABLE IF NOT EXISTS public.viva_maintenance_logs (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  analyzer_pk              TEXT NOT NULL REFERENCES public.viva_analyzers(id) ON DELETE RESTRICT,
  equipment_id             TEXT NOT NULL,
  maintenance_type         TEXT NOT NULL,
  description              TEXT NOT NULL,
  service_provider         TEXT,
  downtime_minutes         INTEGER NOT NULL DEFAULT 0,
  performed_by             TEXT NOT NULL,
  performed_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  next_due_date            DATE,
  status                   TEXT NOT NULL DEFAULT 'COMPLETED',
  linked_sap_pm_order      TEXT,
  notes                    TEXT
);
CREATE INDEX IF NOT EXISTS idx_viva_maint_org ON public.viva_maintenance_logs (organisation_id, analyzer_pk);

-- 16. Immutable Laboratory Audit Trail (ALCOA+ Hash-Chained)
CREATE TABLE IF NOT EXISTS public.viva_audit_events (
  id                       TEXT PRIMARY KEY,
  organisation_id          TEXT NOT NULL,
  entity_type              TEXT NOT NULL,
  entity_id                TEXT NOT NULL,
  action                   TEXT NOT NULL,
  actor_user_id            TEXT NOT NULL,
  actor_name               TEXT NOT NULL,
  actor_role               TEXT NOT NULL,
  reason                   TEXT,
  before_snapshot          JSONB,
  after_snapshot           JSONB,
  signature_ref            TEXT,
  prev_hash                TEXT NOT NULL,
  entry_hash               TEXT NOT NULL,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_viva_audit_org_ts ON public.viva_audit_events (organisation_id, created_at DESC);

-- Prevent UPDATE or DELETE on immutable viva_audit_events
CREATE OR REPLACE FUNCTION public.prevent_viva_audit_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'public.viva_audit_events is append-only (ALCOA+ immutable audit trail).';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_viva_audit_mutation ON public.viva_audit_events;
CREATE TRIGGER trg_prevent_viva_audit_mutation
  BEFORE UPDATE OR DELETE ON public.viva_audit_events
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_viva_audit_mutation();

-- Lock all 16 tables with RLS and revoke direct public/anon/authenticated access
DO $$
DECLARE
  tbl TEXT;
  viva_tables TEXT[] := ARRAY[
    'viva_analyzers',
    'viva_assay_master',
    'viva_sample_registration',
    'viva_specimen_tracking',
    'viva_test_requests',
    'viva_reagent_lots',
    'viva_reagent_consumption',
    'viva_calibrations',
    'viva_qc_runs',
    'viva_processing_queue',
    'viva_instrument_messages',
    'viva_test_results',
    'viva_result_reviews',
    'viva_reports',
    'viva_maintenance_logs',
    'viva_audit_events'
  ];
BEGIN
  FOREACH tbl IN ARRAY viva_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', tbl);
  END LOOP;
END
$$;
