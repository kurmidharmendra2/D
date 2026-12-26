-- ============================================================================
-- Migration 009: Five Core Enterprise Technical Foundations
-- Dharmendra.ai Studio — PostgreSQL 15+ / Supabase
--
-- Additive, non-destructive migration establishing:
--   1. tenant_number_sequences     (Org-scoped unique transaction numbering)
--   2. integration_outbox_events   (Event-driven cross-module bus + retry/idempotency)
--   3. foundation_approval_records (Centralized Maker-Checker approval history)
--   4. foundation_config_records   (Org-scoped business rules & feature settings)
--
-- All tables carry strict organisation_id, FORCE ROW LEVEL SECURITY,
-- foreign key constraints, and optimistic concurrency row_version columns.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Organisation-Specific Unique Transaction Numbering Sequences
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenant_number_sequences (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id   UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  doc_type          TEXT NOT NULL,
  fiscal_year       INTEGER NOT NULL,
  prefix            TEXT NOT NULL,
  last_number       BIGINT NOT NULL DEFAULT 0 CHECK (last_number >= 0),
  pad_length        INTEGER NOT NULL DEFAULT 5 CHECK (pad_length BETWEEN 3 AND 10),
  row_version       INTEGER NOT NULL DEFAULT 1,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_tenant_seq_org_type_fy UNIQUE (organisation_id, doc_type, fiscal_year)
);

CREATE INDEX IF NOT EXISTS idx_tenant_seq_org ON tenant_number_sequences(organisation_id, doc_type);

-- ---------------------------------------------------------------------------
-- 2. Centralized Transactional Integration Outbox (Event-Driven Spine)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS integration_outbox_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id   UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  event_id          TEXT NOT NULL UNIQUE,
  correlation_id    TEXT NOT NULL,
  idempotency_key   TEXT NOT NULL,
  source_module     TEXT NOT NULL,
  target_module     TEXT NOT NULL,
  event_type        TEXT NOT NULL,
  source_doc_ref    TEXT NOT NULL,
  target_doc_ref    TEXT,
  status            TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DELIVERED', 'RETRYING', 'FAILED', 'DEAD_LETTER')),
  attempt_count     INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts      INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 20),
  last_error        TEXT,
  payload_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by_id     TEXT NOT NULL,
  created_by_name   TEXT NOT NULL,
  next_retry_at     TIMESTAMPTZ,
  delivered_at      TIMESTAMPTZ,
  row_version       INTEGER NOT NULL DEFAULT 1,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_outbox_org_idempotency UNIQUE (organisation_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_outbox_org_status ON integration_outbox_events(organisation_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_outbox_org_corr ON integration_outbox_events(organisation_id, correlation_id);

-- ---------------------------------------------------------------------------
-- 3. Centralized Maker-Checker Approval Workflow History (Append-Only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS foundation_approval_records (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id   UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  workflow_id       TEXT NOT NULL,
  module_key        TEXT NOT NULL,
  record_id         TEXT NOT NULL,
  record_ref        TEXT NOT NULL,
  stage             TEXT NOT NULL CHECK (stage IN ('MAKER_SUBMIT', 'CHECKER_REVIEW', 'TECH_REVIEW', 'FINAL_APPROVAL', 'REJECTED', 'RETURNED')),
  decision          TEXT NOT NULL CHECK (decision IN ('SUBMITTED', 'APPROVED', 'REJECTED', 'RETURNED')),
  maker_user_id     TEXT NOT NULL,
  actor_user_id     TEXT NOT NULL,
  actor_name        TEXT NOT NULL,
  actor_role        TEXT NOT NULL,
  reason            TEXT NOT NULL CHECK (char_length(reason) >= 5),
  amount_inr        NUMERIC(18,4),
  signature_id      TEXT,
  server_timestamp  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_no_self_approval_final CHECK (
    decision <> 'APPROVED' OR actor_user_id <> maker_user_id
  )
);

CREATE INDEX IF NOT EXISTS idx_approvals_org_rec ON foundation_approval_records(organisation_id, module_key, record_id, server_timestamp DESC);

DROP TRIGGER IF EXISTS trg_foundation_approvals_immutable ON foundation_approval_records;
CREATE TRIGGER trg_foundation_approvals_immutable
  BEFORE UPDATE OR DELETE ON foundation_approval_records
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_record_mutation();

REVOKE UPDATE, DELETE, TRUNCATE ON foundation_approval_records FROM erp_app_user;
GRANT SELECT, INSERT ON foundation_approval_records TO erp_app_user;

-- ---------------------------------------------------------------------------
-- 4. Organisation-Scoped Configuration Rules & Feature Availability
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS foundation_config_records (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id   UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  config_key        TEXT NOT NULL,
  category          TEXT NOT NULL CHECK (category IN ('FEATURE_FLAG', 'APPROVAL_MATRIX', 'VALIDATION_RULE', 'NUMBERING_POLICY', 'LAYOUT_OVERRIDE', 'INTEGRATION_POLICY')),
  config_value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled           BOOLEAN NOT NULL DEFAULT TRUE,
  reason_for_change TEXT NOT NULL,
  updated_by_id     TEXT NOT NULL,
  updated_by_name   TEXT NOT NULL,
  row_version       INTEGER NOT NULL DEFAULT 1,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_foundation_cfg_org_key UNIQUE (organisation_id, config_key)
);

CREATE INDEX IF NOT EXISTS idx_foundation_cfg_org_cat ON foundation_config_records(organisation_id, category);

-- ---------------------------------------------------------------------------
-- Enable FORCE ROW LEVEL SECURITY on all four foundation tables
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'tenant_number_sequences',
    'integration_outbox_events',
    'foundation_approval_records',
    'foundation_config_records'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I;', tbl || '_tenant_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I
         FOR ALL
         USING (organisation_id = current_org_id() OR is_super_developer_ctx())
         WITH CHECK (organisation_id = current_org_id() OR is_super_developer_ctx());',
      tbl || '_tenant_isolation',
      tbl
    );
  END LOOP;
END
$$;
