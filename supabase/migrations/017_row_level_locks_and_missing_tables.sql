-- =============================================================================
-- Migration 017: Additive Row-Level Optimistic Locking, Idempotency Keys,
--                Serialized Audit Chain Sequence & Missing Core Tables
--
-- RULES:
-- - Purely additive: does NOT edit or drop any existing migration or data.
-- - Enforces tenant isolation with ENABLE + FORCE ROW LEVEL SECURITY.
-- - Runtime connections should use a non-superuser, NOBYPASSRLS role (see DO block).
-- =============================================================================

-- 1. Optimistic locking (version) & idempotency keys on core P2P / Stock / GL tables
ALTER TABLE public.purchase_requisitions
  ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pr_org_idempotency
  ON public.purchase_requisitions (organisation_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_po_org_idempotency
  ON public.purchase_orders (organisation_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.grns
  ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_grn_org_idempotency
  ON public.grns (organisation_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.warehouse_stock_batches
  ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1;

ALTER TABLE public.stock_ledger
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_stock_ledger_org_idempotency
  ON public.stock_ledger (organisation_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.gl_entries
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE INDEX IF NOT EXISTS idx_gl_entries_org_idempotency
  ON public.gl_entries (organisation_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

DO $$
BEGIN
  IF to_regclass('public.material_documents') IS NOT NULL THEN
    ALTER TABLE public.material_documents
      ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
  END IF;
END $$;

-- 2. Serialized hash-chain sequence column on append-only audit_logs
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS chain_seq BIGINT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_audit_logs_org_chain_seq
  ON public.audit_logs (organisation_id, chain_seq)
  WHERE chain_seq IS NOT NULL;

-- 3. Missing core operational / security tables (tenant-isolated with FORCE RLS)
CREATE TABLE IF NOT EXISTS public.activation_tokens (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id    UUID NOT NULL REFERENCES public.organisations(id) ON DELETE RESTRICT,
  user_id            UUID NOT NULL REFERENCES public.erp_users(id) ON DELETE RESTRICT,
  token_hash         TEXT NOT NULL UNIQUE,
  purpose            TEXT NOT NULL DEFAULT 'ACCOUNT_ACTIVATION',
  expires_at         TIMESTAMPTZ NOT NULL,
  used_at            TIMESTAMPTZ,
  created_by_user_id TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.activation_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activation_tokens FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'activation_tokens' AND policyname = 'activation_tokens_tenant_iso'
  ) THEN
    CREATE POLICY activation_tokens_tenant_iso ON public.activation_tokens
      USING (
        current_setting('app.is_super_developer', true) = 'true'
        OR organisation_id::text = current_setting('app.organisation_id', true)
      );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.guest_demo_requests (
  id                 TEXT PRIMARY KEY,
  organisation_name  TEXT NOT NULL,
  applicant_name     TEXT NOT NULL,
  email              TEXT NOT NULL,
  phone              TEXT,
  industry           TEXT,
  status             TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED')),
  requested_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by        TEXT,
  reviewed_at        TIMESTAMPTZ,
  notes              TEXT,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.guest_demo_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_demo_requests FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'guest_demo_requests' AND policyname = 'guest_demo_requests_root_only'
  ) THEN
    CREATE POLICY guest_demo_requests_root_only ON public.guest_demo_requests
      USING (current_setting('app.is_super_developer', true) = 'true');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.integration_configs (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id    UUID NOT NULL REFERENCES public.organisations(id) ON DELETE RESTRICT,
  service_key        TEXT NOT NULL,
  enabled            BOOLEAN NOT NULL DEFAULT FALSE,
  config_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by         TEXT,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_integration_cfg_org_service UNIQUE (organisation_id, service_key)
);
ALTER TABLE public.integration_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_configs FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'integration_configs' AND policyname = 'integration_configs_tenant_iso'
  ) THEN
    CREATE POLICY integration_configs_tenant_iso ON public.integration_configs
      USING (
        current_setting('app.is_super_developer', true) = 'true'
        OR organisation_id::text = current_setting('app.organisation_id', true)
      );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.integration_delegations (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id    UUID NOT NULL REFERENCES public.organisations(id) ON DELETE RESTRICT,
  user_id            TEXT NOT NULL,
  allowed_services   JSONB NOT NULL DEFAULT '[]'::jsonb,
  granted_by         TEXT NOT NULL,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_integration_deleg_org_user UNIQUE (organisation_id, user_id)
);
ALTER TABLE public.integration_delegations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_delegations FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'integration_delegations' AND policyname = 'integration_delegations_tenant_iso'
  ) THEN
    CREATE POLICY integration_delegations_tenant_iso ON public.integration_delegations
      USING (
        current_setting('app.is_super_developer', true) = 'true'
        OR organisation_id::text = current_setting('app.organisation_id', true)
      );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.integration_logs (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id    UUID NOT NULL REFERENCES public.organisations(id) ON DELETE RESTRICT,
  service_key        TEXT NOT NULL,
  action             TEXT NOT NULL,
  actor_user_id      TEXT NOT NULL,
  status             TEXT NOT NULL,
  detail             JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.integration_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_logs FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'integration_logs' AND policyname = 'integration_logs_tenant_iso'
  ) THEN
    CREATE POLICY integration_logs_tenant_iso ON public.integration_logs
      USING (
        current_setting('app.is_super_developer', true) = 'true'
        OR organisation_id::text = current_setting('app.organisation_id', true)
      );
  END IF;
END $$;

-- 4. Safe grant template for non-bypass RLS runtime role (operator creates erp_app_rls)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app_rls') THEN
    GRANT USAGE ON SCHEMA public TO erp_app_rls;
    GRANT SELECT, INSERT, UPDATE ON
      public.purchase_requisitions,
      public.purchase_orders,
      public.grns,
      public.warehouse_stock_batches,
      public.tenant_number_sequences,
      public.activation_tokens,
      public.integration_configs,
      public.integration_delegations
    TO erp_app_rls;
    -- Append-only tables: no UPDATE or DELETE granted
    GRANT SELECT, INSERT ON
      public.stock_ledger,
      public.gl_entries,
      public.audit_logs,
      public.integration_logs
    TO erp_app_rls;
  END IF;
END $$;
