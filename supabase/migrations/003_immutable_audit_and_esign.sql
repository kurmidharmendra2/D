-- ============================================================================
-- Migration 003: Immutable Audit Logs, Formal E-Sign & Backup Metadata
-- Dharmendra.ai Studio — PostgreSQL 15+ / Supabase
--
-- Append-only guarantees:
--   * Database triggers block UPDATE and DELETE on audit_logs,
--     electronic_signatures, and signature_events for ALL roles,
--     including Super-Super Admin.
--   * Application role erp_app_user is also revoked UPDATE/DELETE grants.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Append-Only Immutable Audit Logs (Hash-Chained)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id   UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  actor_user_id     TEXT NOT NULL,
  actor_role        TEXT NOT NULL,
  module_name       TEXT NOT NULL,
  record_id         TEXT,
  action_type       TEXT NOT NULL CHECK (action_type IN (
                      'LOGIN',
                      'LOGOUT',
                      'LOGIN_LOCKOUT',
                      'PASSWORD_RESET',
                      'CREATE',
                      'UPDATE',
                      'DELETE',
                      'APPROVE',
                      'REJECT',
                      'EXPORT',
                      'BACKUP_EXPORT',
                      'BACKUP_VERIFY',
                      'BACKUP_RESTORE',
                      'PERMISSION_CHANGE',
                      'CONFIGURATION_CHANGE',
                      'E_SIGN'
                    )),
  old_value         JSONB,
  new_value         JSONB,
  reason_for_change TEXT,
  ip_or_device_info TEXT,
  server_timestamp  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  prev_hash         TEXT,
  entry_hash        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_time ON audit_logs(organisation_id, server_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_record ON audit_logs(organisation_id, module_name, record_id);

CREATE OR REPLACE FUNCTION prevent_immutable_record_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'SECURITY VIOLATION: % on immutable table % is strictly prohibited for all roles.', TG_OP, TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_record_mutation();

REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM erp_app_user;
GRANT SELECT, INSERT ON audit_logs TO erp_app_user;

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_logs_tenant_isolation ON audit_logs;
CREATE POLICY audit_logs_tenant_isolation ON audit_logs
  FOR ALL
  USING (organisation_id = current_org_id() OR is_super_developer_ctx())
  WITH CHECK (organisation_id = current_org_id() OR is_super_developer_ctx());

-- ---------------------------------------------------------------------------
-- 2. Formal Cryptographic Electronic Signatures
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS document_hashes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id   UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  module_name       TEXT NOT NULL,
  record_id         TEXT NOT NULL,
  document_version  INTEGER NOT NULL DEFAULT 1,
  sha256_hash       TEXT NOT NULL,
  canonical_method  TEXT NOT NULL DEFAULT 'CANONICAL_JSON_V1',
  computed_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_doc_hash_org_rec_ver UNIQUE (organisation_id, module_name, record_id, document_version)
);

CREATE TABLE IF NOT EXISTS signer_identity_verifications (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id      UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  user_id              UUID NOT NULL REFERENCES erp_users(id) ON DELETE RESTRICT,
  verification_method  TEXT NOT NULL CHECK (verification_method IN ('PASSWORD_REAUTH', 'MFA_TOTP', 'CA_DSC_CERTIFICATE', 'AADHAAR_ESIGN')),
  verified_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at           TIMESTAMPTZ NOT NULL,
  ip_address           TEXT,
  metadata             JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS electronic_signatures (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id           UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  document_hash_id          UUID NOT NULL REFERENCES document_hashes(id) ON DELETE RESTRICT,
  signer_user_id            UUID NOT NULL REFERENCES erp_users(id) ON DELETE RESTRICT,
  identity_verification_id  UUID REFERENCES signer_identity_verifications(id),
  module_name               TEXT NOT NULL,
  record_id                 TEXT NOT NULL,
  meaning_of_signature      TEXT NOT NULL,
  signature_algorithm       TEXT NOT NULL DEFAULT 'HMAC-SHA256',
  key_reference             TEXT NOT NULL,
  document_sha256           TEXT NOT NULL,
  signature_digest          TEXT NOT NULL,
  status                    TEXT NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID', 'INVALIDATED_TAMPER', 'REVOKED')),
  signed_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  signer_ip                 TEXT
);

CREATE INDEX IF NOT EXISTS idx_esign_org_record ON electronic_signatures(organisation_id, module_name, record_id);

DROP TRIGGER IF EXISTS trg_electronic_signatures_immutable ON electronic_signatures;
CREATE TRIGGER trg_electronic_signatures_immutable
  BEFORE UPDATE OR DELETE ON electronic_signatures
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_record_mutation();

REVOKE UPDATE, DELETE, TRUNCATE ON electronic_signatures FROM erp_app_user;
GRANT SELECT, INSERT ON electronic_signatures TO erp_app_user;

CREATE TABLE IF NOT EXISTS signature_events (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id  UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  signature_id     UUID NOT NULL REFERENCES electronic_signatures(id) ON DELETE RESTRICT,
  event_type       TEXT NOT NULL CHECK (event_type IN ('SIGNED', 'VERIFIED_VALID', 'VERIFIED_TAMPERED', 'REVOCATION_REQUESTED')),
  actor_user_id    TEXT,
  event_payload    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_signature_events_immutable ON signature_events;
CREATE TRIGGER trg_signature_events_immutable
  BEFORE UPDATE OR DELETE ON signature_events
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_record_mutation();

REVOKE UPDATE, DELETE, TRUNCATE ON signature_events FROM erp_app_user;
GRANT SELECT, INSERT ON signature_events TO erp_app_user;

-- ---------------------------------------------------------------------------
-- 3. Encrypted Tenant Backup Registry
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenant_backups (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id    UUID NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  backup_key         TEXT NOT NULL UNIQUE,
  encryption_cipher  TEXT NOT NULL DEFAULT 'AES-256-GCM',
  plaintext_sha256   TEXT NOT NULL,
  size_bytes         BIGINT NOT NULL CHECK (size_bytes >= 0),
  created_by         UUID REFERENCES erp_users(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_verified_at   TIMESTAMPTZ,
  verification_ok    BOOLEAN
);

-- Enable FORCE RLS across audit, E-Sign & backup tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'document_hashes',
    'signer_identity_verifications',
    'electronic_signatures',
    'signature_events',
    'tenant_backups'
  ]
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
