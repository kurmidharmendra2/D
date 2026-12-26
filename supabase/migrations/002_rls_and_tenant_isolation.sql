-- ============================================================================
-- Migration 002: Strict Row-Level Security (FORCE RLS) & Tenant Isolation
-- Dharmendra.ai Studio — PostgreSQL 15+ / Supabase
--
-- Connection-pool safe: tenant context is set per transaction using
--   SET LOCAL app.organisation_id = '<uuid>';
--   SET LOCAL app.is_super_developer = 'false';
-- ============================================================================

-- Dedicated non-superuser application role (never connects as superuser/BYPASSRLS)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app_user') THEN
    CREATE ROLE erp_app_user NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION current_org_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.organisation_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION is_super_developer_ctx()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(NULLIF(current_setting('app.is_super_developer', true), ''), 'false')::boolean;
$$;

GRANT USAGE ON SCHEMA public TO erp_app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO erp_app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO erp_app_user;

-- Organisations: users can only see their own organisation unless root context
ALTER TABLE organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organisations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_tenant_isolation ON organisations;
CREATE POLICY org_tenant_isolation ON organisations
  USING (id = current_org_id() OR is_super_developer_ctx())
  WITH CHECK (id = current_org_id() OR is_super_developer_ctx());

-- Apply strict FORCE ROW LEVEL SECURITY to every tenant-owned table
DO $$
DECLARE
  tbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'erp_users',
    'sessions',
    'password_reset_tokens',
    'role_matrices',
    'module_privilege_rules',
    'materials',
    'vendors',
    'customers',
    'purchase_requisitions',
    'purchase_orders',
    'grns',
    'warehouse_stock_batches',
    'stock_ledger',
    'production_orders',
    'bmrs',
    'sales_orders',
    'dispatches',
    'gl_entries',
    'ap_invoices',
    'ar_invoices',
    'qc_lots',
    'deviations',
    'capas',
    'sops',
    'employees',
    'payroll_runs',
    'equipment',
    'eway_bills',
    'grn_checklists',
    'erp_records',
    'import_logs',
    'idempotency_keys',
    'root_control_configs',
    'root_config_history'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables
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
