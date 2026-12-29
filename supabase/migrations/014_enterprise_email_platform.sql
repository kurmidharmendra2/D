-- ============================================================================
-- Migration 014: Enterprise Email (Webmail & Communication Platform)
-- Database: Supabase PostgreSQL 15+
--
-- Strictly additive and non-destructive:
--   * Never drops, truncates, or modifies existing ERP tables or data.
--   * Stores multi-tenant mailbox accounts, sender identities, messages,
--     threads, drafts, attachment metadata (no large binaries in rows),
--     templates, signatures, contacts, sync checkpoints, scheduled jobs,
--     notification rules, and immutable audit events.
--   * Row-Level Security enabled on every table (server DB role enforced).
-- ============================================================================

-- 1. Mailbox Accounts
CREATE TABLE IF NOT EXISTS public.email_mailbox_accounts (
  id                TEXT PRIMARY KEY,
  organisation_id   TEXT NOT NULL,
  owner_user_id     TEXT,
  display_name      TEXT NOT NULL,
  email_address     TEXT NOT NULL,
  mailbox_type      TEXT NOT NULL DEFAULT 'PERSONAL',
  department        TEXT,
  provider          TEXT NOT NULL DEFAULT 'NONE',
  can_send          BOOLEAN NOT NULL DEFAULT FALSE,
  can_sync_inbox    BOOLEAN NOT NULL DEFAULT FALSE,
  status            TEXT NOT NULL DEFAULT 'PENDING_CONFIG',
  last_sync_at      TIMESTAMPTZ,
  last_sync_status  TEXT,
  last_sync_error   TEXT,
  sync_checkpoint   TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, email_address)
);
CREATE INDEX IF NOT EXISTS idx_email_mailboxes_org ON public.email_mailbox_accounts (organisation_id);

-- 2. Authorised Sender Identities
CREATE TABLE IF NOT EXISTS public.email_sender_identities (
  id                  TEXT PRIMARY KEY,
  organisation_id     TEXT NOT NULL,
  email_address       TEXT NOT NULL,
  display_name        TEXT NOT NULL,
  identity_type       TEXT NOT NULL DEFAULT 'PERSONAL',
  department          TEXT,
  authorized_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  authorized_roles    JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_default_owner    BOOLEAN NOT NULL DEFAULT FALSE,
  verified            BOOLEAN NOT NULL DEFAULT FALSE,
  active              BOOLEAN NOT NULL DEFAULT TRUE,
  created_by          TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, email_address)
);
CREATE INDEX IF NOT EXISTS idx_email_identities_org ON public.email_sender_identities (organisation_id);

-- 3. Threads
CREATE TABLE IF NOT EXISTS public.email_threads (
  id                 TEXT PRIMARY KEY,
  organisation_id    TEXT NOT NULL,
  subject            TEXT NOT NULL,
  provider_thread_id TEXT,
  participant_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  message_count      INTEGER NOT NULL DEFAULT 1,
  last_message_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_threads_org_last ON public.email_threads (organisation_id, last_message_at DESC);

-- 4. Messages Metadata & Sanitized Content
CREATE TABLE IF NOT EXISTS public.email_messages (
  id                         TEXT PRIMARY KEY,
  organisation_id            TEXT NOT NULL,
  thread_id                  TEXT NOT NULL,
  mailbox_account_id         TEXT,
  folder                     TEXT NOT NULL DEFAULT 'INBOX',
  previous_folder            TEXT,
  direction                  TEXT NOT NULL DEFAULT 'INBOUND',
  delivery_status            TEXT NOT NULL DEFAULT 'RECEIVED',
  from_address               TEXT NOT NULL,
  from_name                  TEXT NOT NULL,
  authorized_sender_user_id  TEXT,
  to_recipients              JSONB NOT NULL DEFAULT '[]'::jsonb,
  cc_recipients              JSONB NOT NULL DEFAULT '[]'::jsonb,
  bcc_recipients             JSONB NOT NULL DEFAULT '[]'::jsonb,
  reply_to                   TEXT,
  subject                    TEXT NOT NULL,
  body_html                  TEXT NOT NULL DEFAULT '',
  body_text                  TEXT NOT NULL DEFAULT '',
  snippet                    TEXT NOT NULL DEFAULT '',
  provider_message_id        TEXT,
  rfc_message_id             TEXT NOT NULL,
  in_reply_to                TEXT,
  references_headers         JSONB NOT NULL DEFAULT '[]'::jsonb,
  provider_thread_id         TEXT,
  provider_used              TEXT,
  idempotency_key            TEXT,
  error_code                 TEXT,
  error_message              TEXT,
  retry_count                INTEGER NOT NULL DEFAULT 0,
  is_read                    BOOLEAN NOT NULL DEFAULT FALSE,
  is_starred                 BOOLEAN NOT NULL DEFAULT FALSE,
  is_important               BOOLEAN NOT NULL DEFAULT FALSE,
  has_attachments            BOOLEAN NOT NULL DEFAULT FALSE,
  labels                     JSONB NOT NULL DEFAULT '[]'::jsonb,
  category                   TEXT,
  linked_module              TEXT,
  linked_doc_ref             TEXT,
  snoozed_until              TIMESTAMPTZ,
  scheduled_for              TIMESTAMPTZ,
  sent_at                    TIMESTAMPTZ,
  received_at                TIMESTAMPTZ,
  trashed_at                 TIMESTAMPTZ,
  security_flags             JSONB NOT NULL DEFAULT '{}'::jsonb,
  owner_user_id              TEXT,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_messages_org_folder ON public.email_messages (organisation_id, folder, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_messages_org_thread ON public.email_messages (organisation_id, thread_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_email_messages_org_provider_id
  ON public.email_messages (organisation_id, provider_message_id)
  WHERE provider_message_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_email_messages_org_idempotency
  ON public.email_messages (organisation_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 5. Drafts
CREATE TABLE IF NOT EXISTS public.email_drafts (
  id                  TEXT PRIMARY KEY,
  organisation_id     TEXT NOT NULL,
  owner_user_id       TEXT NOT NULL,
  owner_email         TEXT NOT NULL,
  thread_id           TEXT,
  reply_mode          TEXT NOT NULL DEFAULT 'NEW',
  reply_to_message_id TEXT,
  in_reply_to         TEXT,
  references_headers  JSONB NOT NULL DEFAULT '[]'::jsonb,
  from_address        TEXT NOT NULL,
  from_name           TEXT NOT NULL,
  to_recipients       JSONB NOT NULL DEFAULT '[]'::jsonb,
  cc_recipients       JSONB NOT NULL DEFAULT '[]'::jsonb,
  bcc_recipients      JSONB NOT NULL DEFAULT '[]'::jsonb,
  subject             TEXT NOT NULL DEFAULT '',
  body_html           TEXT NOT NULL DEFAULT '',
  body_text           TEXT NOT NULL DEFAULT '',
  signature_id        TEXT,
  template_id         TEXT,
  attachment_ids      JSONB NOT NULL DEFAULT '[]'::jsonb,
  linked_module       TEXT,
  linked_doc_ref      TEXT,
  scheduled_for       TIMESTAMPTZ,
  idempotency_key     TEXT NOT NULL,
  autosave_version    INTEGER NOT NULL DEFAULT 1,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_drafts_org_owner ON public.email_drafts (organisation_id, owner_user_id);

-- 6. Attachment Metadata (binaries stored in Supabase Storage / server disk outside DB rows)
CREATE TABLE IF NOT EXISTS public.email_attachments (
  id                     TEXT PRIMARY KEY,
  organisation_id        TEXT NOT NULL,
  message_id             TEXT,
  draft_id               TEXT,
  file_name              TEXT NOT NULL,
  mime_type              TEXT NOT NULL,
  size_bytes             BIGINT NOT NULL,
  sha256                 TEXT NOT NULL,
  storage_backend        TEXT NOT NULL,
  storage_path           TEXT NOT NULL,
  provider_attachment_id TEXT,
  uploaded_by_user_id    TEXT NOT NULL,
  uploaded_by_name       TEXT NOT NULL,
  scan_status            TEXT NOT NULL DEFAULT 'VERIFIED',
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_attachments_org_msg ON public.email_attachments (organisation_id, message_id);

-- 7. Reusable Email Templates
CREATE TABLE IF NOT EXISTS public.email_templates (
  id                 TEXT PRIMARY KEY,
  organisation_id    TEXT NOT NULL,
  name               TEXT NOT NULL,
  category           TEXT NOT NULL,
  subject_template   TEXT NOT NULL,
  body_html_template TEXT NOT NULL,
  body_text_template TEXT NOT NULL,
  variables          JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_system_default  BOOLEAN NOT NULL DEFAULT FALSE,
  active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_by         TEXT NOT NULL,
  created_by_name    TEXT NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_templates_org_cat ON public.email_templates (organisation_id, category);

-- 8. Email Signatures
CREATE TABLE IF NOT EXISTS public.email_signatures (
  id                        TEXT PRIMARY KEY,
  organisation_id           TEXT NOT NULL,
  owner_user_id             TEXT,
  name                      TEXT NOT NULL,
  scope                     TEXT NOT NULL DEFAULT 'PERSONAL',
  department                TEXT,
  employee_name             TEXT NOT NULL,
  designation               TEXT NOT NULL,
  official_email            TEXT NOT NULL,
  contact_number            TEXT,
  organisation_name         TEXT NOT NULL,
  logo_url                  TEXT,
  website                   TEXT,
  address                   TEXT,
  disclaimer                TEXT,
  include_phone_on_external BOOLEAN NOT NULL DEFAULT FALSE,
  rendered_html             TEXT NOT NULL,
  rendered_text             TEXT NOT NULL,
  is_default                BOOLEAN NOT NULL DEFAULT FALSE,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_signatures_org ON public.email_signatures (organisation_id, owner_user_id);

-- 9. Saved & Recent Contacts
CREATE TABLE IF NOT EXISTS public.email_contacts (
  id              TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  owner_user_id   TEXT NOT NULL,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  designation     TEXT,
  department      TEXT,
  company         TEXT,
  category        TEXT NOT NULL DEFAULT 'CONTACT',
  last_used_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  use_count       INTEGER NOT NULL DEFAULT 1,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, owner_user_id, email)
);
CREATE INDEX IF NOT EXISTS idx_email_contacts_org_owner ON public.email_contacts (organisation_id, owner_user_id);

-- 10. Persistent Scheduled Send Jobs (serverless-safe, survives restarts)
CREATE TABLE IF NOT EXISTS public.email_scheduled_jobs (
  id              TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  owner_user_id   TEXT NOT NULL,
  message_id      TEXT NOT NULL,
  draft_id        TEXT,
  scheduled_for   TIMESTAMPTZ NOT NULL,
  status          TEXT NOT NULL DEFAULT 'PENDING',
  attempt_count   INTEGER NOT NULL DEFAULT 0,
  max_attempts    INTEGER NOT NULL DEFAULT 3,
  last_error      TEXT,
  idempotency_key TEXT NOT NULL,
  processed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_email_sched_pending ON public.email_scheduled_jobs (status, scheduled_for);

-- 11. ERP Workflow Notification Rules
CREATE TABLE IF NOT EXISTS public.email_notification_rules (
  id                      TEXT PRIMARY KEY,
  organisation_id         TEXT NOT NULL,
  module_key              TEXT NOT NULL,
  event_key               TEXT NOT NULL,
  event_label             TEXT NOT NULL,
  enabled                 BOOLEAN NOT NULL DEFAULT FALSE,
  template_id             TEXT,
  sender_identity_address TEXT,
  recipient_roles         JSONB NOT NULL DEFAULT '[]'::jsonb,
  recipient_emails        JSONB NOT NULL DEFAULT '[]'::jsonb,
  include_record_owner    BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by              TEXT NOT NULL,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, module_key, event_key)
);
CREATE INDEX IF NOT EXISTS idx_email_rules_org ON public.email_notification_rules (organisation_id);

-- 12. Inbox Sync Checkpoints
CREATE TABLE IF NOT EXISTS public.email_sync_checkpoints (
  id                  TEXT PRIMARY KEY,
  organisation_id     TEXT NOT NULL,
  mailbox_account_id  TEXT NOT NULL,
  provider            TEXT NOT NULL,
  history_id_cursor   TEXT,
  page_token          TEXT,
  last_synced_at      TIMESTAMPTZ,
  synced_count        INTEGER NOT NULL DEFAULT 0,
  last_status         TEXT NOT NULL DEFAULT 'NOT_CONFIGURED',
  last_error          TEXT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, mailbox_account_id)
);

-- 13. Immutable Email Audit Events
CREATE TABLE IF NOT EXISTS public.email_audit_events (
  id              TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  actor_user_id   TEXT NOT NULL,
  actor_name      TEXT NOT NULL,
  actor_email     TEXT,
  action          TEXT NOT NULL,
  target_id       TEXT,
  summary         TEXT NOT NULL,
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_email_audit_org_time ON public.email_audit_events (organisation_id, created_at DESC);

-- Enable Row-Level Security on all new tables (backend service role enforces tenant isolation)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'email_mailbox_accounts',
    'email_sender_identities',
    'email_threads',
    'email_messages',
    'email_drafts',
    'email_attachments',
    'email_templates',
    'email_signatures',
    'email_contacts',
    'email_scheduled_jobs',
    'email_notification_rules',
    'email_sync_checkpoints',
    'email_audit_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_server_only', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL USING (auth.role() = ''service_role'') WITH CHECK (auth.role() = ''service_role'');',
      tbl || '_server_only',
      tbl
    );
  END LOOP;
END $$;
