-- Migration 011: Durable RLS-Locked Server Runtime State for Vercel Serverless & Multi-Instance Hosting
-- Non-destructive and additive: preserves all existing 001..010 tables and data.
-- Only the server-side PostgreSQL connection role (DATABASE_URL) may access this table;
-- zero anon/authenticated policies are granted.

CREATE TABLE IF NOT EXISTS public.erp_runtime_state (
  state_key TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.erp_runtime_state ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.erp_runtime_state FROM PUBLIC;
REVOKE ALL ON TABLE public.erp_runtime_state FROM anon;
REVOKE ALL ON TABLE public.erp_runtime_state FROM authenticated;
