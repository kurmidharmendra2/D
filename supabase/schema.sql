-- Dharmendra ERP — Normalized PostgreSQL / Supabase Relational Schema
-- Strictly enforces organisation_id multi-tenant isolation via Row-Level Security (RLS)
-- Compatible with Supabase SQL Editor and standard PostgreSQL 15+.

create extension if not exists "pgcrypto";

-- 1. Organisations (Tenants)
create table if not exists public.organisations (
  organisation_id text primary key,
  name text not null,
  industry text not null,
  gstin text default '',
  city text default '',
  enabled_modules jsonb default '[]'::jsonb,
  schema_config jsonb default '{}'::jsonb,
  created_by_user_id text not null,
  created_at timestamptz not null default now()
);

-- 2. Users (Persistent auth lockout, password history, dynamic role privileges)
create table if not exists public.erp_users (
  id text primary key,
  organisation_id text not null references public.organisations(organisation_id) on delete restrict,
  name text not null,
  email text,
  mobile text,
  department text not null,
  role_title text not null,
  role_template text not null,
  status text not null check (status in ('ACTIVE','PENDING_APPROVAL','PENDING_ADMIN_APPROVAL','REJECTED','SUSPENDED')),
  is_guest boolean not null default false,
  is_super_admin boolean not null default false,
  is_super_developer boolean not null default false,
  password_hash text,
  password_history jsonb not null default '[]'::jsonb,
  must_change_password boolean not null default false,
  password_last_changed_at timestamptz,
  failed_login_attempts integer not null default 0,
  locked_until timestamptz,
  requested_by_user_id text,
  requested_by_name text,
  requested_modules jsonb default '[]'::jsonb,
  reporting_manager text,
  linked_employee_code text,
  privileges jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_erp_users_org on public.erp_users (organisation_id);
create index if not exists idx_erp_users_email on public.erp_users (lower(email));

-- 3. Role Privilege Matrices (Per-Organisation Customizable Templates)
create table if not exists public.role_matrices (
  matrix_key text primary key, -- format: <ORG_ID>::<ROLE_TEMPLATE>
  organisation_id text not null references public.organisations(organisation_id) on delete restrict,
  role_template text not null,
  privileges jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists idx_role_matrices_org on public.role_matrices (organisation_id);

-- 4. Immutable Audit Logs (Maker-Checker attribution & lifetime retention)
create table if not exists public.audit_logs (
  id text primary key,
  organisation_id text not null references public.organisations(organisation_id) on delete restrict,
  user_id text not null,
  user_name text not null,
  user_role text not null,
  module text not null,
  action text not null,
  record_ref text not null,
  old_value text not null default '',
  new_value text not null default '',
  created_by_user_id text,
  created_by_name text,
  approved_by_user_id text,
  approved_by_name text,
  approved_at timestamptz,
  timestamp timestamptz not null default now()
);
create index if not exists idx_audit_logs_org_ts on public.audit_logs (organisation_id, timestamp desc);

-- 5. Bulk Excel/CSV Import Logs
create table if not exists public.import_logs (
  id text primary key,
  organisation_id text not null references public.organisations(organisation_id) on delete restrict,
  entity_type text not null,
  file_name text not null,
  total_rows integer not null default 0,
  valid_rows integer not null default 0,
  excluded_rows integer not null default 0,
  error_rows integer not null default 0,
  imported_count integer not null default 0,
  status text not null check (status in ('SUCCESS','PARTIAL','FAILED')),
  error_summary text,
  imported_by_user_id text not null,
  imported_by_name text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_import_logs_org on public.import_logs (organisation_id, created_at desc);

-- 6. Normalized Operational ERP Records (MM, WM, PP, SD, FI, CO, QM, PM, PLM, PS, Gate, HCM, Payroll)
-- Generic tenant-scoped JSONB document table enables zero-loss relational sync for every ERP collection
-- while preserving typed indexed columns for Maker-Checker & workflow diagnostics.
create table if not exists public.erp_records (
  collection_name text not null,
  record_id text not null,
  organisation_id text not null references public.organisations(organisation_id) on delete restrict,
  doc_number text,
  workflow_stage text,
  status text,
  created_by_user_id text,
  approved_by_user_id text,
  approved_at timestamptz,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (collection_name, record_id)
);
create index if not exists idx_erp_records_org_col on public.erp_records (organisation_id, collection_name);
create index if not exists idx_erp_records_workflow on public.erp_records (organisation_id, workflow_stage, status);

-- 7. Key Precision Operational Tables (Explicit decimal numeric(18,4) columns)
create table if not exists public.purchase_orders (
  id text primary key,
  organisation_id text not null references public.organisations(organisation_id) on delete restrict,
  po_number text not null,
  pr_number text,
  vendor_id text not null,
  material_code text not null,
  qty numeric(18,4) not null default 0,
  unit_price numeric(18,4) not null default 0,
  gst_pct numeric(8,4) not null default 0,
  total_amount numeric(18,4) not null default 0,
  workflow_stage text not null default 'SUBMITTED',
  status text not null default 'PENDING_APPROVAL',
  created_by_user_id text,
  last_modified_by_user_id text,
  checked_by_user_id text,
  checked_at timestamptz,
  approved_by_user_id text,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_po_org on public.purchase_orders (organisation_id, created_at desc);

create table if not exists public.warehouse_stock_batches (
  id text primary key,
  organisation_id text not null references public.organisations(organisation_id) on delete restrict,
  batch_number text not null,
  material_code text not null,
  material_name text not null,
  material_type text not null,
  store_type text,
  bin_location text not null,
  qty numeric(18,4) not null default 0,
  uom text not null,
  reorder_level numeric(18,4) not null default 0,
  unit_cost numeric(18,4) not null default 0,
  potency_pct numeric(8,4),
  lod_pct numeric(8,4),
  qc_status text not null,
  expiry_date date
);
create index if not exists idx_stock_org on public.warehouse_stock_batches (organisation_id, material_code);

-- =========================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES — STRICT TENANT ISOLATION
-- =========================================================================
alter table public.organisations enable row level security;
alter table public.erp_users enable row level security;
alter table public.role_matrices enable row level security;
alter table public.audit_logs enable row level security;
alter table public.import_logs enable row level security;
alter table public.erp_records enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.warehouse_stock_batches enable row level security;

-- Helper: extract organisation_id claim from JWT (app_metadata.organisation_id)
create or replace function public.current_org_id() returns text
language sql stable as $$
  select coalesce(
    auth.jwt() -> 'app_metadata' ->> 'organisation_id',
    current_setting('app.organisation_id', true),
    ''
  );
$$;

-- Helper: check if caller is server service_role
create or replace function public.is_service_or_root() returns boolean
language sql stable as $$
  select auth.role() = 'service_role'
    or coalesce((auth.jwt() -> 'app_metadata' ->> 'is_super_developer')::boolean, false);
$$;

-- Tenant isolation policies
create policy "org_select_isolated" on public.organisations
  for select using (public.is_service_or_root() or organisation_id = public.current_org_id());

create policy "users_select_isolated" on public.erp_users
  for select using (public.is_service_or_root() or organisation_id = public.current_org_id());

create policy "role_matrices_isolated" on public.role_matrices
  for all using (public.is_service_or_root() or organisation_id = public.current_org_id())
  with check (public.is_service_or_root() or organisation_id = public.current_org_id());

-- Audit logs are immutable: SELECT + INSERT only (no UPDATE/DELETE for non-service roles)
create policy "audit_logs_select_isolated" on public.audit_logs
  for select using (public.is_service_or_root() or organisation_id = public.current_org_id());
create policy "audit_logs_insert_isolated" on public.audit_logs
  for insert with check (public.is_service_or_root() or organisation_id = public.current_org_id());

create policy "import_logs_isolated" on public.import_logs
  for all using (public.is_service_or_root() or organisation_id = public.current_org_id())
  with check (public.is_service_or_root() or organisation_id = public.current_org_id());

create policy "erp_records_isolated" on public.erp_records
  for all using (public.is_service_or_root() or organisation_id = public.current_org_id())
  with check (public.is_service_or_root() or organisation_id = public.current_org_id());

create policy "purchase_orders_isolated" on public.purchase_orders
  for all using (public.is_service_or_root() or organisation_id = public.current_org_id())
  with check (public.is_service_or_root() or organisation_id = public.current_org_id());

create policy "warehouse_batches_isolated" on public.warehouse_stock_batches
  for all using (public.is_service_or_root() or organisation_id = public.current_org_id())
  with check (public.is_service_or_root() or organisation_id = public.current_org_id());
