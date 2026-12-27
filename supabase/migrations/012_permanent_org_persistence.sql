-- ============================================================================
-- Migration 012: Permanent Organisation Persistence, Optimistic Concurrency
-- & Accidental-Delete Protection (Supabase PostgreSQL 15+)
--
-- Strictly additive and non-destructive:
--   * Never drops, truncates, or resets existing tables or records.
--   * Adds optimistic-concurrency version column to public.erp_runtime_state.
--   * Creates RLS-locked public.erp_organisations_registry for direct SQL lookup
--     and read-after-write verification on every organisation registration.
--   * Safely extends public.organisations (if migration 001 is present).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.erp_runtime_state (
  state_key   TEXT PRIMARY KEY,
  payload     JSONB NOT NULL,
  version     BIGINT NOT NULL DEFAULT 1,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.erp_runtime_state
  ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1;

ALTER TABLE public.erp_runtime_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.erp_runtime_state FROM PUBLIC;
REVOKE ALL ON TABLE public.erp_runtime_state FROM anon;
REVOKE ALL ON TABLE public.erp_runtime_state FROM authenticated;

-- Dedicated relational registry of organisations (authoritative audit & read-after-write verification)
CREATE TABLE IF NOT EXISTS public.erp_organisations_registry (
  organisation_code   TEXT PRIMARY KEY,
  legal_name          TEXT NOT NULL,
  industry            TEXT NOT NULL,
  gstin               TEXT,
  city                TEXT NOT NULL DEFAULT 'Enterprise HQ',
  enabled_modules     JSONB NOT NULL DEFAULT '[]'::jsonb,
  schema_config       JSONB,
  created_by_user_id  TEXT,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.erp_organisations_registry ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.erp_organisations_registry FROM PUBLIC;
REVOKE ALL ON TABLE public.erp_organisations_registry FROM anon;
REVOKE ALL ON TABLE public.erp_organisations_registry FROM authenticated;

-- Guard against accidental DELETE of registered organisations at the database level
CREATE OR REPLACE FUNCTION public.prevent_erp_org_accidental_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF COALESCE(current_setting('app.allow_org_archive', true), 'false') <> 'true' THEN
    RAISE EXCEPTION 'Direct DELETE on public.erp_organisations_registry is blocked to prevent tenant data loss. Set is_active = FALSE to archive.';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_erp_org_delete ON public.erp_organisations_registry;
CREATE TRIGGER trg_prevent_erp_org_delete
  BEFORE DELETE ON public.erp_organisations_registry
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_erp_org_accidental_delete();

-- Safely extend public.organisations if migration 001 has already been applied
DO $$
BEGIN
  IF to_regclass('public.organisations') IS NOT NULL THEN
    ALTER TABLE public.organisations
      ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT 'Enterprise HQ';
    ALTER TABLE public.organisations
      ADD COLUMN IF NOT EXISTS enabled_modules JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE public.organisations
      ADD COLUMN IF NOT EXISTS schema_config JSONB;
    ALTER TABLE public.organisations
      ADD COLUMN IF NOT EXISTS created_by_user_id TEXT;
  END IF;
END
$$;

-- Dedicated relational user registry for authoritative account resolution & read-after-write verification
-- Stores non-secret lookup columns + encrypted/hashed user JSONB payload; strictly locked to server DB role.
CREATE TABLE IF NOT EXISTS public.erp_users_registry (
  user_id             TEXT PRIMARY KEY,
  organisation_code   TEXT NOT NULL,
  email               TEXT,
  mobile              TEXT,
  full_name           TEXT NOT NULL,
  role_template       TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'ACTIVE',
  is_super_admin      BOOLEAN NOT NULL DEFAULT FALSE,
  is_super_developer  BOOLEAN NOT NULL DEFAULT FALSE,
  user_payload        JSONB NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_erp_users_registry_org
  ON public.erp_users_registry (organisation_code);
CREATE INDEX IF NOT EXISTS idx_erp_users_registry_email_lower
  ON public.erp_users_registry (LOWER(email))
  WHERE email IS NOT NULL;

ALTER TABLE public.erp_users_registry ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.erp_users_registry FROM PUBLIC;
REVOKE ALL ON TABLE public.erp_users_registry FROM anon;
REVOKE ALL ON TABLE public.erp_users_registry FROM authenticated;

