import fs from 'node:fs';
import path from 'node:path';
import Decimal from 'decimal.js';
import pg from 'pg';
import { loadAndValidateEnv } from './envConfig.ts';

const { Pool } = pg;

export const REQUIRED_PG_MIGRATIONS = [
  '001_core_multi_tenant_schema.sql',
  '002_rls_and_tenant_isolation.sql',
  '003_immutable_audit_and_esign.sql',
  '004_atomic_transactions_and_lockout.sql',
  '005_sap_mm_p2p_backbone.sql',
  '006_sap_wm_ewm_gmp_foundation.sql',
  '007_sap_pp_pi_foundation.sql',
  '008_sap_sd_o2c_enterprise.sql',
  '009_enterprise_foundations.sql',
  '010_root_admin_security_mfa.sql',
];

export interface PgReadinessStatus {
  driverStatus: 'PENDING_CREDENTIALS' | 'CONFIGURED_READY' | 'CONNECTED' | 'CONNECTION_ERROR';
  databaseUrlConfigured: boolean;
  directUrlConfigured: boolean;
  supabaseConfigured: boolean;
  migrationsDirectory: string;
  requiredMigrations: string[];
  lastError?: string;
  pitrGuidance: string;
}

let activePool: pg.Pool | null = null;
let lastConnectionStatus: 'UNKNOWN' | 'CONNECTED' | 'ERROR' = 'UNKNOWN';
let lastConnectionError: string | undefined;

function sanitizePgError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'PostgreSQL connection error.';
  return raw
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DATABASE_URL]')
    .replace(/password=[^\s&;]+/gi, 'password=[REDACTED]')
    .slice(0, 240);
}

function buildSslOption(connectionString: string): false | { rejectUnauthorized: boolean } {
  const mode = (process.env.PG_SSL_MODE || '').trim().toLowerCase();
  if (mode === 'disable') return false;
  if (mode === 'require-no-verify') return { rejectUnauthorized: false };
  if (/localhost|127\.0\.0\.1/i.test(connectionString) && mode !== 'require') return false;
  return { rejectUnauthorized: true };
}

export function getPgPool(): pg.Pool | null {
  const cfg = loadAndValidateEnv();
  if (!cfg.databaseUrl) return null;
  if (activePool) return activePool;

  const isVercel = process.env.VERCEL === '1';
  const defaultPoolMax = isVercel ? '2' : '10';
  const maxParsed = Number(process.env.PG_POOL_MAX || defaultPoolMax);
  const max = Number.isInteger(maxParsed) && maxParsed >= 1 && maxParsed <= 100 ? maxParsed : Number(defaultPoolMax);

  activePool = new Pool({
    connectionString: cfg.databaseUrl,
    ssl: buildSslOption(cfg.databaseUrl),
    max,
    idleTimeoutMillis: isVercel ? 10_000 : 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: isVercel,
    application_name: isVercel ? 'dharmendra-erp-vercel' : 'dharmendra-erp-server',
  });
  activePool.on('error', (err) => {
    lastConnectionStatus = 'ERROR';
    lastConnectionError = sanitizePgError(err);
  });
  return activePool;
}

export async function closePgPool(): Promise<void> {
  if (!activePool) return;
  const pool = activePool;
  activePool = null;
  lastConnectionStatus = 'UNKNOWN';
  await pool.end();
}

export async function checkPostgresHealth(): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
  const pool = getPgPool();
  if (!pool) {
    lastConnectionStatus = 'UNKNOWN';
    lastConnectionError = undefined;
    return { ok: false, error: 'DATABASE_URL is not configured.' };
  }
  const start = Date.now();
  try {
    await pool.query('SELECT 1 AS ok');
    lastConnectionStatus = 'CONNECTED';
    lastConnectionError = undefined;
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    const safeErr = sanitizePgError(err);
    lastConnectionStatus = 'ERROR';
    lastConnectionError = safeErr;
    return { ok: false, error: safeErr };
  }
}

export function getPostgresReadinessStatus(): PgReadinessStatus {
  const cfg = loadAndValidateEnv();
  let driverStatus: PgReadinessStatus['driverStatus'] = 'PENDING_CREDENTIALS';
  if (cfg.databaseUrl) {
    driverStatus =
      lastConnectionStatus === 'CONNECTED'
        ? 'CONNECTED'
        : lastConnectionStatus === 'ERROR'
          ? 'CONNECTION_ERROR'
          : 'CONFIGURED_READY';
  }
  return {
    driverStatus,
    databaseUrlConfigured: Boolean(cfg.databaseUrl),
    directUrlConfigured: Boolean(cfg.directDatabaseUrl),
    supabaseConfigured: Boolean(cfg.supabaseUrl),
    migrationsDirectory: 'supabase/migrations',
    requiredMigrations: [...REQUIRED_PG_MIGRATIONS],
    ...(lastConnectionError ? { lastError: lastConnectionError } : {}),
    pitrGuidance:
      'Enable WAL archiving / Point-in-Time Recovery (PITR) in Supabase Pro+ (or your managed PostgreSQL provider). Free tiers do not guarantee PITR.',
  };
}

export interface MigrationRunResult {
  dryRun: boolean;
  applied: string[];
  skipped: string[];
  migrationsDirectory: string;
}

/**
 * Executes ordered SQL migrations from supabase/migrations/ using DIRECT_DATABASE_URL (or DATABASE_URL).
 * Tracks applied filenames inside public.erp_schema_migrations inside a transaction per file.
 */
export async function runPostgresMigrations(options?: {
  dryRun?: boolean;
  migrationsDir?: string;
}): Promise<MigrationRunResult> {
  const dryRun = Boolean(options?.dryRun);
  const migrationsDir = options?.migrationsDir
    ? path.resolve(options.migrationsDir)
    : path.resolve(process.cwd(), 'supabase', 'migrations');

  const files = REQUIRED_PG_MIGRATIONS.filter((file) =>
    fs.existsSync(path.join(migrationsDir, file))
  );
  if (files.length !== REQUIRED_PG_MIGRATIONS.length) {
    const missing = REQUIRED_PG_MIGRATIONS.filter((f) => !files.includes(f));
    throw new Error(`Missing migration SQL file(s): ${missing.join(', ')}`);
  }

  if (dryRun) {
    return { dryRun: true, applied: [], skipped: [...files], migrationsDirectory: migrationsDir };
  }

  const cfg = loadAndValidateEnv();
  const migrationConnStr = cfg.directDatabaseUrl || cfg.databaseUrl;
  if (!migrationConnStr) {
    throw new Error('DIRECT_DATABASE_URL or DATABASE_URL is required to run PostgreSQL migrations.');
  }

  const client = new pg.Client({
    connectionString: migrationConnStr,
    ssl: buildSslOption(migrationConnStr),
    connectionTimeoutMillis: 15_000,
    application_name: 'dharmendra-erp-migrator',
  });

  const applied: string[] = [];
  const skipped: string[] = [];

  await client.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.erp_schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const existingRows = await client.query<{ filename: string }>(
      'SELECT filename FROM public.erp_schema_migrations'
    );
    const alreadyApplied = new Set(existingRows.rows.map((r) => r.filename));

    for (const file of files) {
      if (alreadyApplied.has(file)) {
        skipped.push(file);
        continue;
      }
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO public.erp_schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration failed in ${file}: ${sanitizePgError(err)}`);
      }
    }
    return { dryRun: false, applied, skipped, migrationsDirectory: migrationsDir };
  } finally {
    await client.end();
  }
}

/**
 * Decimal-safe NUMERIC(18,4) sanitizer eliminating JavaScript floating-point drift
 * before writing financial values, quantities, weighbridge weights, potency, or LOD values.
 */
export function toNumeric18_4(value: string | number, fieldLabel = 'value'): string {
  const d = new Decimal(value);
  if (!d.isFinite()) {
    throw new Error(`Invalid numeric value for ${fieldLabel}.`);
  }
  const rounded = d.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  if (rounded.abs().greaterThan('99999999999999.9999')) {
    throw new Error(`${fieldLabel} exceeds NUMERIC(18,4) bounds.`);
  }
  return rounded.toFixed(4);
}

export interface PgQueryClientLike {
  query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[]; rowCount: number | null }>;
}

/**
 * Strict transaction-scoped tenant context guard for PostgreSQL RLS execution.
 * Guarantees connection-pool safety via SET LOCAL (auto-cleared on COMMIT/ROLLBACK).
 */
export async function runWithTenantContext<T>(
  client: PgQueryClientLike,
  context: { organisationId: string; userId: string; isSuperDeveloper: boolean },
  fn: (tx: PgQueryClientLike) => Promise<T>
): Promise<T> {
  if (!context.organisationId || !context.organisationId.trim()) {
    throw new Error('Mandatory organisation_id is required for tenant-scoped database transactions.');
  }
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.organisation_id', $1, true)", [context.organisationId]);
    await client.query("SELECT set_config('app.actor_user_id', $1, true)", [context.userId]);
    await client.query("SELECT set_config('app.is_super_developer', $1, true)", [
      context.isSuperDeveloper ? 'true' : 'false',
    ]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

export async function executeWithTenantPool<T>(
  context: { organisationId: string; userId: string; isSuperDeveloper: boolean },
  fn: (tx: PgQueryClientLike) => Promise<T>
): Promise<T> {
  const pool = getPgPool();
  if (!pool) {
    throw new Error('PostgreSQL pool unavailable: DATABASE_URL is not configured.');
  }
  const client = await pool.connect();
  try {
    return await runWithTenantContext(client, context, fn);
  } finally {
    client.release();
  }
}

let runtimeTableReady = false;
async function ensureRuntimeStateTable(pool: pg.Pool): Promise<void> {
  if (runtimeTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.erp_runtime_state (
      state_key TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE public.erp_runtime_state ENABLE ROW LEVEL SECURITY;
  `);
  runtimeTableReady = true;
}

/**
 * Loads persisted ERP state snapshot from Supabase PostgreSQL when DATABASE_URL is configured.
 * RLS is enabled with zero anon/authenticated policies so only the server DB role can access it.
 */
export async function loadRuntimeStateFromPostgres<T>(stateKey = 'primary'): Promise<T | null> {
  const pool = getPgPool();
  if (!pool) return null;
  try {
    await ensureRuntimeStateTable(pool);
    const res = await pool.query<{ payload: T }>(
      'SELECT payload FROM public.erp_runtime_state WHERE state_key = $1',
      [stateKey]
    );
    lastConnectionStatus = 'CONNECTED';
    lastConnectionError = undefined;
    return res.rows[0]?.payload ?? null;
  } catch (err) {
    lastConnectionStatus = 'ERROR';
    lastConnectionError = sanitizePgError(err);
    console.warn(`[Dharmendra ERP PG Load Warning] ${lastConnectionError}`);
    return null;
  }
}

/**
 * Persists ERP state snapshot durably into Supabase PostgreSQL (used on Vercel & external prod).
 */
export async function saveRuntimeStateToPostgres(stateKey: string, payload: unknown): Promise<boolean> {
  const pool = getPgPool();
  if (!pool) return false;
  try {
    await ensureRuntimeStateTable(pool);
    await pool.query(
      `INSERT INTO public.erp_runtime_state (state_key, payload, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (state_key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
      [stateKey, JSON.stringify(payload)]
    );
    lastConnectionStatus = 'CONNECTED';
    lastConnectionError = undefined;
    return true;
  } catch (err) {
    lastConnectionStatus = 'ERROR';
    lastConnectionError = sanitizePgError(err);
    console.warn(`[Dharmendra ERP PG Save Warning] ${lastConnectionError}`);
    return false;
  }
}
