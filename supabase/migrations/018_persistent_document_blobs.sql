-- 018_persistent_document_blobs.sql
-- Additive persistent binary/base64 document storage so uploaded and controlled
-- SOP/Annexure PDFs survive serverless cold starts and ephemeral /tmp resets.

CREATE TABLE IF NOT EXISTS public.document_blobs (
  doc_id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  content_base64 TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  sha256_checksum TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_document_blobs_org
  ON public.document_blobs (organisation_id);

ALTER TABLE public.document_blobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_blobs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS document_blobs_tenant_isolation ON public.document_blobs;
CREATE POLICY document_blobs_tenant_isolation
  ON public.document_blobs
  USING (
    current_setting('app.organisation_id', true) IS NOT NULL
    AND organisation_id = current_setting('app.organisation_id', true)
  )
  WITH CHECK (
    current_setting('app.organisation_id', true) IS NOT NULL
    AND organisation_id = current_setting('app.organisation_id', true)
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app_rls') THEN
    GRANT SELECT, INSERT, UPDATE ON public.document_blobs TO erp_app_rls;
  END IF;
END $$;
