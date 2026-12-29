-- 015_global_regulatory_compliance.sql
-- Additive, RLS-locked multi-tenant schema for the 3-layer Global Regulatory Compliance,
-- Software Governance & Industry Validation Framework in Dharmendra.ai Studio ERP.

CREATE TABLE IF NOT EXISTS public.grc_org_profiles (
  organisation_id TEXT PRIMARY KEY,
  primary_country TEXT NOT NULL DEFAULT 'INDIA',
  operating_jurisdictions JSONB NOT NULL DEFAULT '["INDIA","GLOBAL"]'::jsonb,
  operating_states JSONB NOT NULL DEFAULT '[]'::jsonb,
  industry_sectors JSONB NOT NULL DEFAULT '["ALL_ENTERPRISE"]'::jsonb,
  organisation_type TEXT NOT NULL DEFAULT '',
  business_activities TEXT NOT NULL DEFAULT '',
  products_or_services TEXT NOT NULL DEFAULT '',
  software_categories JSONB NOT NULL DEFAULT '["ERP"]'::jsonb,
  modules_in_use JSONB NOT NULL DEFAULT '[]'::jsonb,
  data_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  customer_locations JSONB NOT NULL DEFAULT '[]'::jsonb,
  employee_locations JSONB NOT NULL DEFAULT '[]'::jsonb,
  handles_payment_card_data BOOLEAN NOT NULL DEFAULT false,
  handles_medical_devices BOOLEAN NOT NULL DEFAULT false,
  operates_ot_scada BOOLEAN NOT NULL DEFAULT false,
  requires_gxp_validation BOOLEAN NOT NULL DEFAULT false,
  contractual_frameworks JSONB NOT NULL DEFAULT '[]'::jsonb,
  compliance_officer_name TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grc_control_assessments (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  regulation_id TEXT NOT NULL,
  control_id TEXT NOT NULL,
  status TEXT NOT NULL,
  owner_name TEXT NOT NULL DEFAULT '',
  justification TEXT,
  evidence_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_reviewed_at TIMESTAMPTZ,
  next_review_date DATE,
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, regulation_id, control_id)
);

CREATE TABLE IF NOT EXISTS public.grc_evidence_items (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  regulation_id TEXT NOT NULL,
  control_id TEXT,
  title TEXT NOT NULL,
  evidence_type TEXT NOT NULL,
  reference_code TEXT NOT NULL,
  storage_ref TEXT,
  valid_until DATE,
  sha256 TEXT,
  uploaded_by_user_id TEXT NOT NULL,
  uploaded_by_name TEXT NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT false,
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grc_validation_records (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  system_name TEXT NOT NULL,
  module_key TEXT NOT NULL,
  gamp_category TEXT NOT NULL,
  software_version TEXT NOT NULL,
  stage TEXT NOT NULL,
  artifact_ref TEXT NOT NULL,
  title TEXT NOT NULL,
  linked_requirement_id TEXT,
  summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  approved_by_user_id TEXT,
  approved_by_name TEXT,
  approved_at TIMESTAMPTZ,
  signature_id TEXT,
  next_review_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grc_privacy_assets (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  asset_name TEXT NOT NULL,
  module_key TEXT NOT NULL,
  data_category TEXT NOT NULL,
  classification TEXT NOT NULL,
  lawful_basis TEXT NOT NULL,
  purpose TEXT NOT NULL,
  retention_days INTEGER NOT NULL,
  cross_border_transfer BOOLEAN NOT NULL DEFAULT false,
  transfer_mechanism TEXT,
  encryption_at_rest BOOLEAN NOT NULL DEFAULT true,
  encryption_in_transit BOOLEAN NOT NULL DEFAULT true,
  consent_required BOOLEAN NOT NULL DEFAULT false,
  dpia_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
  owner_name TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grc_privacy_requests (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  request_type TEXT NOT NULL,
  framework TEXT NOT NULL,
  subject_ref TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL,
  due_date DATE NOT NULL,
  resolution_notes TEXT,
  handled_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grc_privacy_breaches (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  incident_ref TEXT NOT NULL,
  title TEXT NOT NULL,
  severity TEXT NOT NULL,
  data_categories_affected JSONB NOT NULL DEFAULT '[]'::jsonb,
  estimated_individuals_affected INTEGER NOT NULL DEFAULT 0,
  detected_at TIMESTAMPTZ NOT NULL,
  regulator_notification_required BOOLEAN NOT NULL DEFAULT false,
  regulator_notified_at TIMESTAMPTZ,
  containment_summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  reported_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grc_audit_plans (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  audit_ref TEXT NOT NULL,
  title TEXT NOT NULL,
  audit_type TEXT NOT NULL,
  scope_regulation_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  lead_auditor_user_id TEXT NOT NULL,
  lead_auditor_name TEXT NOT NULL,
  scheduled_date DATE NOT NULL,
  status TEXT NOT NULL,
  summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grc_audit_findings (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  audit_id TEXT NOT NULL,
  finding_ref TEXT NOT NULL,
  regulation_id TEXT NOT NULL,
  control_id TEXT,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  root_cause TEXT,
  corrective_action TEXT,
  preventive_action TEXT,
  effectiveness_check TEXT,
  owner_name TEXT NOT NULL,
  due_date DATE NOT NULL,
  status TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  closed_by_user_id TEXT,
  closed_by_name TEXT,
  closed_at TIMESTAMPTZ,
  signature_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grc_regulatory_changes (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  regulation_id TEXT NOT NULL,
  change_ref TEXT NOT NULL,
  title TEXT NOT NULL,
  authority TEXT NOT NULL,
  source_url TEXT NOT NULL,
  change_type TEXT NOT NULL,
  effective_date DATE NOT NULL,
  impact_summary TEXT NOT NULL,
  affected_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL,
  human_review_required BOOLEAN NOT NULL DEFAULT true,
  assigned_owner TEXT,
  sop_update_ref TEXT,
  validation_update_ref TEXT,
  approved_by_user_id TEXT,
  approved_by_name TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grc_third_party_assessments (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  vendor_name TEXT NOT NULL,
  service_category TEXT NOT NULL,
  data_shared TEXT NOT NULL,
  dpa_signed BOOLEAN NOT NULL DEFAULT false,
  risk_tier TEXT NOT NULL,
  claimed_certifications TEXT NOT NULL DEFAULT '',
  independent_verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION',
  encryption_standard TEXT NOT NULL DEFAULT '',
  incident_sla TEXT NOT NULL DEFAULT '',
  last_reviewed_at TIMESTAMPTZ,
  next_review_date DATE,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grc_ot_assets (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  asset_code TEXT NOT NULL,
  asset_name TEXT NOT NULL,
  asset_type TEXT NOT NULL,
  plant_zone TEXT NOT NULL,
  network_segment TEXT NOT NULL,
  public_internet_exposed BOOLEAN NOT NULL DEFAULT false,
  isolated_from_corporate_erp BOOLEAN NOT NULL DEFAULT true,
  firmware_version TEXT NOT NULL DEFAULT '',
  last_patch_review_date DATE,
  backup_verified BOOLEAN NOT NULL DEFAULT false,
  standard_ref TEXT NOT NULL DEFAULT 'IEC 62443',
  risk_status TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grc_test_evidence (
  id TEXT PRIMARY KEY,
  organisation_id TEXT NOT NULL,
  test_id TEXT NOT NULL,
  requirement_id TEXT NOT NULL,
  regulation_id TEXT NOT NULL,
  description TEXT NOT NULL,
  environment TEXT NOT NULL,
  test_data_ref TEXT NOT NULL,
  expected_result TEXT NOT NULL,
  actual_result TEXT NOT NULL,
  status TEXT NOT NULL,
  executed_at TIMESTAMPTZ NOT NULL,
  tester_user_id TEXT NOT NULL,
  tester_name TEXT NOT NULL,
  defect_ref TEXT,
  approved_by TEXT,
  approved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_grc_controls_org ON public.grc_control_assessments (organisation_id, regulation_id);
CREATE INDEX IF NOT EXISTS idx_grc_evidence_org ON public.grc_evidence_items (organisation_id, regulation_id);
CREATE INDEX IF NOT EXISTS idx_grc_validation_org ON public.grc_validation_records (organisation_id, stage);
CREATE INDEX IF NOT EXISTS idx_grc_findings_org ON public.grc_audit_findings (organisation_id, status);
CREATE INDEX IF NOT EXISTS idx_grc_changes_org ON public.grc_regulatory_changes (organisation_id, status);
CREATE INDEX IF NOT EXISTS idx_grc_tests_org ON public.grc_test_evidence (organisation_id, regulation_id);

-- Lock every table with Row Level Security (server service_role only)
ALTER TABLE public.grc_org_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_control_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_evidence_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_validation_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_privacy_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_privacy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_privacy_breaches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_audit_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_audit_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_regulatory_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_third_party_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_ot_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grc_test_evidence ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'grc_org_profiles', 'grc_control_assessments', 'grc_evidence_items',
    'grc_validation_records', 'grc_privacy_assets', 'grc_privacy_requests',
    'grc_privacy_breaches', 'grc_audit_plans', 'grc_audit_findings',
    'grc_regulatory_changes', 'grc_third_party_assessments', 'grc_ot_assets',
    'grc_test_evidence'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS service_role_all ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY service_role_all ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
      tbl
    );
  END LOOP;
END $$;
