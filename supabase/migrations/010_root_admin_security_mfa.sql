-- ============================================================================
-- Migration 010: Super-Super Admin Security, MFA, Recovery & Event Logs
-- Dharmendra.ai Studio — PostgreSQL 15+ / Supabase
--
-- Additive, non-destructive migration preserving all existing ERP tables.
-- Stores ONLY encrypted MFA secrets, SHA-256 hashed tokens/OTPs/recovery codes,
-- and bcrypt password history hashes (never plaintext secrets).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Root MFA Configuration (TOTP Secret Encrypted at Rest)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS root_mfa_configurations (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  UUID NOT NULL UNIQUE REFERENCES erp_users(id) ON DELETE RESTRICT,
  organisation_id          UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  mfa_enabled              BOOLEAN NOT NULL DEFAULT FALSE,
  encrypted_totp_secret    TEXT,
  last_used_totp_step      BIGINT,
  enrolled_at              TIMESTAMPTZ,
  last_verified_at         TIMESTAMPTZ,
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 2. Single-Use Hashed Backup Recovery Codes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS root_recovery_codes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES erp_users(id) ON DELETE RESTRICT,
  organisation_id   UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  code_hash         TEXT NOT NULL,
  used_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_root_recovery_code_hash UNIQUE (user_id, code_hash)
);

CREATE INDEX IF NOT EXISTS idx_root_recovery_codes_user ON root_recovery_codes(user_id) WHERE used_at IS NULL;

-- ---------------------------------------------------------------------------
-- 3. Short-Lived Hashed Password Recovery Tokens / OTPs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS root_recovery_tokens (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES erp_users(id) ON DELETE RESTRICT,
  organisation_id   UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  channel           TEXT NOT NULL CHECK (channel IN ('EMAIL', 'MOBILE', 'RECOVERY_LINK')),
  token_hash        TEXT NOT NULL,
  attempts          INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts      INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
  expires_at        TIMESTAMPTZ NOT NULL,
  used_at           TIMESTAMPTZ,
  requested_ip      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_root_recovery_tokens_user ON root_recovery_tokens(user_id, expires_at DESC);

-- ---------------------------------------------------------------------------
-- 4. Password History Protection (Bcrypt Hashes Only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS root_password_history (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES erp_users(id) ON DELETE RESTRICT,
  password_hash     TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_root_pwd_hist_user ON root_password_history(user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 5. Append-Only Root Security Activity Log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS root_security_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           TEXT NOT NULL,
  organisation_id   UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  event_type        TEXT NOT NULL,
  outcome           TEXT NOT NULL CHECK (outcome IN ('SUCCESS', 'FAILURE', 'ALERT')),
  summary           TEXT NOT NULL,
  ip_address        TEXT,
  session_id        TEXT,
  device_info       TEXT,
  server_timestamp  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_root_sec_events_time ON root_security_events(organisation_id, server_timestamp DESC);

DROP TRIGGER IF EXISTS trg_root_security_events_immutable ON root_security_events;
CREATE TRIGGER trg_root_security_events_immutable
  BEFORE UPDATE OR DELETE ON root_security_events
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_record_mutation();

REVOKE UPDATE, DELETE, TRUNCATE ON root_security_events FROM erp_app_user;
GRANT SELECT, INSERT ON root_security_events TO erp_app_user;

-- ---------------------------------------------------------------------------
-- Enable FORCE ROW LEVEL SECURITY across all root security tables
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'root_mfa_configurations',
    'root_recovery_codes',
    'root_recovery_tokens',
    'root_password_history',
    'root_security_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I;', tbl || '_root_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I
         FOR ALL
         USING (is_super_developer_ctx())
         WITH CHECK (is_super_developer_ctx());',
      tbl || '_root_isolation',
      tbl
    );
  END LOOP;
END
$$;
