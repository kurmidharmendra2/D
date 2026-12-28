import fs from 'node:fs';
import path from 'node:path';
import Decimal from 'decimal.js';
import pg from 'pg';
import { loadAndValidateEnv, validateDatabaseUrl, type DatabaseUrlDiagnostics } from './envConfig.ts';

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
  '011_vercel_runtime_state.sql',
  '012_permanent_org_persistence.sql',
];

export interface PgReadinessStatus {
  driverStatus: 'PENDING_CREDENTIALS' | 'CONFIGURED_READY' | 'CONNECTED' | 'CONNECTION_ERROR';
  databaseUrlConfigured: boolean;
  directUrlConfigured: boolean;
  supabaseConfigured: boolean;
  databaseConfig: DatabaseUrlDiagnostics;
  directDatabaseConfig?: DatabaseUrlDiagnostics;
  migrationsDirectory: string;
  requiredMigrations: string[];
  lastError?: string;
  pitrGuidance: string;
}

let activePool: pg.Pool | null = null;
let lastConnectionStatus: 'UNKNOWN' | 'CONNECTED' | 'ERROR' = 'UNKNOWN';
let lastConnectionError: string | undefined;
let lastVerifiedAtIso: string | undefined;

/**
 * Returns true ONLY after a real PostgreSQL query (such as SELECT 1 or table read/write)
 * has succeeded on this runtime. Never true based solely on DATABASE_URL being present.
 */
export function isPostgresQueryVerified(): boolean {
  return lastConnectionStatus === 'CONNECTED';
}

export function getLastPostgresVerifiedAt(): string | undefined {
  return lastVerifiedAtIso;
}

function sanitizePgError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string' && err.trim()
        ? err
        : 'PostgreSQL connection error.';
  return raw
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DATABASE_URL]')
    .replace(/password=[^\s&;]+/gi, 'password=[REDACTED]')
    .slice(0, 240);
}

function resolveSslCa(): string | undefined {
  const raw = (process.env.PG_SSL_CA || '').trim();
  if (!raw) return undefined;
  if (raw.includes('BEGIN CERTIFICATE')) return raw.replace(/\\n/g, '\n');
  try {
    const decoded = Buffer.from(raw, 'base64').toString('utf8');
    if (decoded.includes('BEGIN CERTIFICATE')) return decoded;
  } catch {
    // Ignore invalid base64
  }
  return undefined;
}

function formatDbConfigError(varName: string, diag: DatabaseUrlDiagnostics): string {
  const hostLabel = diag.hostname || 'unparsed';
  const detail = diag.issues.join(' ');
  return `[FATAL DB CONFIG ERROR] ${varName} is invalid (host=${hostLabel}): ${detail}`;
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function buildSslOption(
  diag: DatabaseUrlDiagnostics
): false | { rejectUnauthorized: boolean; ca?: string } {
  const mode = (process.env.PG_SSL_MODE || '').trim().toLowerCase();
  const ca = resolveSslCa();
  if (mode === 'disable') return false;
  if (ca) return { rejectUnauthorized: true, ca };
  if (mode === 'require-no-verify' || mode === 'no-verify') {
    return { rejectUnauthorized: false };
  }
  const urlSslMode = diag.sslModeParam;
  if (urlSslMode === 'disable' && mode !== 'require' && mode !== 'verify-full') {
    return false;
  }
  if (urlSslMode === 'no-verify' && mode !== 'require' && mode !== 'verify-full') {
    return { rejectUnauthorized: false };
  }
  const isLoopback =
    diag.hostname === 'localhost' || diag.hostname === '127.0.0.1' || diag.hostname === '[::1]';
  if (isLoopback && mode !== 'require' && mode !== 'verify-full' && urlSslMode !== 'require' && urlSslMode !== 'verify-full') {
    return false;
  }
  return { rejectUnauthorized: true };
}

/**
 * Builds an explicit pg.ClientConfig from a validated PostgreSQL URL without passing raw
 * connectionString query params (like pgbouncer=true or statement_timeout) to Supavisor
 * Transaction Pooler, and avoids pg-connection-string sslmode alias overrides.
 */
function buildExplicitClientConfig(
  connectionString: string,
  varName: string,
  overrides: {
    connectionTimeoutMillis: number;
    query_timeout?: number;
    application_name: string;
  }
): pg.ClientConfig {
  const diag = validateDatabaseUrl(connectionString, varName);
  if (!diag.valid || !diag.hostname || !diag.database) {
    throw new Error(formatDbConfigError(varName, diag));
  }
  const parsed = new URL(connectionString);
  const rawHost = parsed.hostname;
  const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
  return {
    host,
    port: diag.port ?? 5432,
    database: diag.database,
    user: safeDecodeURIComponent(parsed.username),
    password: safeDecodeURIComponent(parsed.password),
    ssl: buildSslOption(diag),
    connectionTimeoutMillis: overrides.connectionTimeoutMillis,
    ...(overrides.query_timeout ? { query_timeout: overrides.query_timeout } : {}),
    application_name: overrides.application_name,
  };
}

function enhancePgErrorHint(sanitized: string): string {
  if (/ENOTFOUND\s+base\b/i.test(sanitized)) {
    return `${sanitized} (Hint: DATABASE_URL resolves to invalid placeholder host "base". Set the real Supabase PostgreSQL pooler URI in Vercel Environment Variables and redeploy.)`;
  }
  if (/ENOTFOUND/i.test(sanitized)) {
    return `${sanitized} (Hint: Verify the hostname in DATABASE_URL and use the Supabase Transaction/Session Pooler URI for IPv4 serverless runtimes.)`;
  }
  if (/SELF_SIGNED_CERT_IN_CHAIN|DEPTH_ZERO_SELF_SIGNED_CERT|UNABLE_TO_GET_ISSUER_CERT/i.test(sanitized)) {
    return `${sanitized} (Hint: set PG_SSL_CA or PG_SSL_MODE=require-no-verify for Supabase pooler TLS)`;
  }
  return sanitized;
}

export function getPgPool(): pg.Pool | null {
  const cfg = loadAndValidateEnv();
  if (cfg.databaseUrlInvalid) {
    const errMsg = formatDbConfigError('DATABASE_URL', cfg.databaseUrlDiagnostics);
    lastConnectionStatus = 'ERROR';
    lastConnectionError = sanitizePgError(errMsg);
    throw new Error(errMsg);
  }
  if (!cfg.databaseUrl) return null;
  if (activePool) return activePool;

  const isVercel = process.env.VERCEL === '1';
  const defaultPoolMax = isVercel ? '2' : '10';
  const maxParsed = Number(process.env.PG_POOL_MAX || defaultPoolMax);
  const max = Number.isInteger(maxParsed) && maxParsed >= 1 && maxParsed <= 100 ? maxParsed : Number(defaultPoolMax);

  const clientConfig = buildExplicitClientConfig(cfg.databaseUrl, 'DATABASE_URL', {
    connectionTimeoutMillis: 10_000,
    query_timeout: 15_000,
    application_name: isVercel ? 'dharmendra-erp-vercel' : 'dharmendra-erp-server',
  });

  activePool = new Pool({
    ...clientConfig,
    max,
    idleTimeoutMillis: isVercel ? 10_000 : 30_000,
    allowExitOnIdle: isVercel,
  });
  activePool.on('error', (err) => {
    lastConnectionStatus = 'ERROR';
    lastConnectionError = enhancePgErrorHint(sanitizePgError(err));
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
  const cfg = loadAndValidateEnv();
  if (cfg.databaseUrlInvalid) {
    const safeErr = sanitizePgError(formatDbConfigError('DATABASE_URL', cfg.databaseUrlDiagnostics));
    lastConnectionStatus = 'ERROR';
    lastConnectionError = safeErr;
    return { ok: false, error: safeErr };
  }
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
    lastVerifiedAtIso = new Date().toISOString();
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    const safeErr = enhancePgErrorHint(sanitizePgError(err));
    lastConnectionStatus = 'ERROR';
    lastConnectionError = safeErr;
    return { ok: false, error: safeErr };
  }
}

export interface PgSchemaCheckResult {
  checked: boolean;
  runtimeStateTable: boolean;
  organisationsRegistryTable: boolean;
  usersRegistryTable: boolean;
  coreOrganisationsTable: boolean;
  error?: string;
}

/**
 * Non-destructive schema readiness check for /api/health?checkDb=1 diagnostics.
 */
export async function getPostgresSchemaCheck(): Promise<PgSchemaCheckResult> {
  const cfg = loadAndValidateEnv();
  if (cfg.databaseUrlInvalid) {
    return {
      checked: false,
      runtimeStateTable: false,
      organisationsRegistryTable: false,
      usersRegistryTable: false,
      coreOrganisationsTable: false,
      error: sanitizePgError(formatDbConfigError('DATABASE_URL', cfg.databaseUrlDiagnostics)),
    };
  }
  const pool = getPgPool();
  if (!pool) {
    return {
      checked: false,
      runtimeStateTable: false,
      organisationsRegistryTable: false,
      usersRegistryTable: false,
      coreOrganisationsTable: false,
      error: 'DATABASE_URL is not configured.',
    };
  }
  try {
    const res = await pool.query<{
      rt: string | null;
      org_reg: string | null;
      usr_reg: string | null;
      core_org: string | null;
    }>(`
      SELECT
        to_regclass('public.erp_runtime_state')::text AS rt,
        to_regclass('public.erp_organisations_registry')::text AS org_reg,
        to_regclass('public.erp_users_registry')::text AS usr_reg,
        to_regclass('public.organisations')::text AS core_org
    `);
    const row = res.rows[0];
    return {
      checked: true,
      runtimeStateTable: Boolean(row?.rt),
      organisationsRegistryTable: Boolean(row?.org_reg),
      usersRegistryTable: Boolean(row?.usr_reg),
      coreOrganisationsTable: Boolean(row?.core_org),
    };
  } catch (err) {
    return {
      checked: false,
      runtimeStateTable: false,
      organisationsRegistryTable: false,
      usersRegistryTable: false,
      coreOrganisationsTable: false,
      error: enhancePgErrorHint(sanitizePgError(err)),
    };
  }
}

export function getPostgresReadinessStatus(): PgReadinessStatus {
  const cfg = loadAndValidateEnv();
  let driverStatus: PgReadinessStatus['driverStatus'] = 'PENDING_CREDENTIALS';
  let effectiveLastError = lastConnectionError;
  if (cfg.databaseUrlInvalid) {
    driverStatus = 'CONNECTION_ERROR';
    effectiveLastError = sanitizePgError(formatDbConfigError('DATABASE_URL', cfg.databaseUrlDiagnostics));
  } else if (cfg.databaseUrl) {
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
    databaseConfig: cfg.databaseUrlDiagnostics,
    ...(cfg.directDatabaseUrlDiagnostics.configured
      ? { directDatabaseConfig: cfg.directDatabaseUrlDiagnostics }
      : {}),
    migrationsDirectory: 'supabase/migrations',
    requiredMigrations: [...REQUIRED_PG_MIGRATIONS],
    ...(effectiveLastError ? { lastError: effectiveLastError } : {}),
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
  if (cfg.directDatabaseUrlDiagnostics.configured && !cfg.directDatabaseUrlDiagnostics.valid) {
    throw new Error(formatDbConfigError('DIRECT_DATABASE_URL', cfg.directDatabaseUrlDiagnostics));
  }
  if (!cfg.directDatabaseUrl && cfg.databaseUrlInvalid) {
    throw new Error(formatDbConfigError('DATABASE_URL', cfg.databaseUrlDiagnostics));
  }
  const migrationConnStr = cfg.directDatabaseUrl || cfg.databaseUrl;
  const migrationVarName = cfg.directDatabaseUrl ? 'DIRECT_DATABASE_URL' : 'DATABASE_URL';
  if (!migrationConnStr) {
    throw new Error('DIRECT_DATABASE_URL or DATABASE_URL is required to run PostgreSQL migrations.');
  }

  const client = new pg.Client(
    buildExplicitClientConfig(migrationConnStr, migrationVarName, {
      connectionTimeoutMillis: 15_000,
      query_timeout: 60_000,
      application_name: 'dharmendra-erp-migrator',
    })
  );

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
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.erp_runtime_state (
        state_key TEXT PRIMARY KEY,
        payload JSONB NOT NULL,
        version BIGINT NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await pool.query(
      'ALTER TABLE public.erp_runtime_state ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1'
    );
    await pool.query('ALTER TABLE public.erp_runtime_state ENABLE ROW LEVEL SECURITY');
    runtimeTableReady = true;
  } catch (err) {
    runtimeTableReady = false;
    throw err;
  }
}

let orgRegistryTableReady = false;
async function ensureOrgRegistryTable(pool: pg.Pool): Promise<void> {
  if (orgRegistryTableReady) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.erp_organisations_registry (
        organisation_code TEXT PRIMARY KEY,
        legal_name TEXT NOT NULL,
        industry TEXT NOT NULL,
        gstin TEXT,
        city TEXT NOT NULL DEFAULT 'Enterprise HQ',
        enabled_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
        schema_config JSONB,
        created_by_user_id TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await pool.query('ALTER TABLE public.erp_organisations_registry ENABLE ROW LEVEL SECURITY');
    orgRegistryTableReady = true;
  } catch (err) {
    orgRegistryTableReady = false;
    throw err;
  }
}

export type RuntimeStateLoadResult<T> =
  | { status: 'OK'; found: true; payload: T; version: number; updatedAt: string | null }
  | { status: 'OK'; found: false }
  | { status: 'ERROR'; error: string };

/**
 * Loads persisted ERP state snapshot from Supabase PostgreSQL and strictly
 * distinguishes an empty table (found: false) from a connection/query error (status: 'ERROR')
 * so callers NEVER accidentally overwrite production data with demo seed data.
 */
export async function loadRuntimeStateFromPostgresDetailed<T>(
  stateKey = 'primary'
): Promise<RuntimeStateLoadResult<T>> {
  const pool = getPgPool();
  if (!pool) return { status: 'ERROR', error: 'DATABASE_URL is not configured.' };
  try {
    await ensureRuntimeStateTable(pool);
    const res = await pool.query<{ payload: T; version: string | number | null; updated_at: Date | string | null }>(
      'SELECT payload, version, updated_at FROM public.erp_runtime_state WHERE state_key = $1',
      [stateKey]
    );
    lastConnectionStatus = 'CONNECTED';
    lastConnectionError = undefined;
    const row = res.rows[0];
    if (!row) {
      return { status: 'OK', found: false };
    }
    const versionNum = Number(row.version ?? 1);
    return {
      status: 'OK',
      found: true,
      payload: row.payload,
      version: Number.isFinite(versionNum) && versionNum >= 1 ? versionNum : 1,
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    };
  } catch (err) {
    runtimeTableReady = false;
    lastConnectionStatus = 'ERROR';
    lastConnectionError = sanitizePgError(err);
    console.warn(`[Dharmendra ERP PG Load Warning] ${lastConnectionError}`);
    return { status: 'ERROR', error: lastConnectionError };
  }
}

/**
 * Backward-compatible loader returning payload or null.
 */
export async function loadRuntimeStateFromPostgres<T>(stateKey = 'primary'): Promise<T | null> {
  const result = await loadRuntimeStateFromPostgresDetailed<T>(stateKey);
  return result.status === 'OK' && result.found ? result.payload : null;
}

/**
 * Transactionally saves ERP state into Supabase PostgreSQL using SELECT ... FOR UPDATE
 * row locking and an optional mergeFn so concurrent serverless invocations NEVER
 * silently overwrite newly registered organisations, users, or audit logs.
 */
export async function saveRuntimeStateToPostgresChecked<T>(
  stateKey: string,
  payload: T,
  options: { mergeFn?: (remote: T, incoming: T) => T } = {}
): Promise<{ ok: true; version: number; mergedPayload: T } | { ok: false; error: string }> {
  const pool = getPgPool();
  if (!pool) return { ok: false, error: 'DATABASE_URL is not configured.' };
  let client: pg.PoolClient | null = null;
  try {
    await ensureRuntimeStateTable(pool);
    client = await pool.connect();
    await client.query('BEGIN');
    const existingRes = await client.query<{ payload: T; version: string | number | null }>(
      'SELECT payload, version FROM public.erp_runtime_state WHERE state_key = $1 FOR UPDATE',
      [stateKey]
    );
    const existingRow = existingRes.rows[0];
    const nextVersion = existingRow ? Math.max(1, Number(existingRow.version ?? 1)) + 1 : 1;
    const finalPayload =
      existingRow && options.mergeFn ? options.mergeFn(existingRow.payload, payload) : payload;

    await client.query(
      `INSERT INTO public.erp_runtime_state (state_key, payload, version, updated_at)
       VALUES ($1, $2::jsonb, $3, NOW())
       ON CONFLICT (state_key) DO UPDATE
         SET payload = EXCLUDED.payload,
             version = EXCLUDED.version,
             updated_at = NOW()`,
      [stateKey, JSON.stringify(finalPayload), nextVersion]
    );
    await client.query('COMMIT');
    lastConnectionStatus = 'CONNECTED';
    lastConnectionError = undefined;
    return { ok: true, version: nextVersion, mergedPayload: finalPayload };
  } catch (err) {
    if (client) {
      await client.query('ROLLBACK').catch(() => undefined);
    }
    runtimeTableReady = false;
    lastConnectionStatus = 'ERROR';
    lastConnectionError = sanitizePgError(err);
    console.warn(`[Dharmendra ERP PG Save Warning] ${lastConnectionError}`);
    return { ok: false, error: lastConnectionError };
  } finally {
    client?.release();
  }
}

/**
 * Backward-compatible boolean save helper.
 */
export async function saveRuntimeStateToPostgres(stateKey: string, payload: unknown): Promise<boolean> {
  const result = await saveRuntimeStateToPostgresChecked(stateKey, payload);
  return result.ok;
}

export interface PgOrganisationRecord {
  organisation_id: string;
  name: string;
  industry: string;
  gstin?: string;
  city?: string;
  enabledModules?: string[];
  schemaConfig?: unknown;
  createdByUserId?: string;
  createdAt?: string;
}

/**
 * Persists an organisation record durably into public.erp_organisations_registry
 * AND mirrors into public.organisations (if migration 001 is present).
 * Runs inside a transaction with app.is_super_developer='true' for FORCE RLS compatibility.
 */
export async function upsertOrganisationToPostgres(
  org: PgOrganisationRecord,
  options?: { failIfExists?: boolean }
): Promise<{ ok: true; syncedCoreTable: boolean } | { ok: false; error: string; duplicate?: boolean }> {
  const pool = getPgPool();
  if (!pool) return { ok: false, error: 'DATABASE_URL is not configured.' };
  let client: pg.PoolClient | null = null;
  const code = org.organisation_id.trim().toUpperCase();
  try {
    await ensureOrgRegistryTable(pool);
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.is_super_developer', 'true', true)");

    if (options?.failIfExists) {
      const insertRes = await client.query<{ organisation_code: string }>(
        `INSERT INTO public.erp_organisations_registry
           (organisation_code, legal_name, industry, gstin, city, enabled_modules, schema_config, created_by_user_id, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, TRUE, COALESCE($9::timestamptz, NOW()), NOW())
         ON CONFLICT (organisation_code) DO NOTHING
         RETURNING organisation_code`,
        [
          code,
          org.name,
          org.industry,
          org.gstin || null,
          org.city || 'Enterprise HQ',
          JSON.stringify(org.enabledModules ?? []),
          org.schemaConfig ? JSON.stringify(org.schemaConfig) : null,
          org.createdByUserId || null,
          org.createdAt || null,
        ]
      );
      if (insertRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return { ok: false, error: `Organisation ${code} already exists.`, duplicate: true };
      }
    } else {
      await client.query(
        `INSERT INTO public.erp_organisations_registry
           (organisation_code, legal_name, industry, gstin, city, enabled_modules, schema_config, created_by_user_id, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, TRUE, COALESCE($9::timestamptz, NOW()), NOW())
         ON CONFLICT (organisation_code) DO UPDATE SET
           legal_name = EXCLUDED.legal_name,
           industry = EXCLUDED.industry,
           gstin = EXCLUDED.gstin,
           city = EXCLUDED.city,
           enabled_modules = EXCLUDED.enabled_modules,
           schema_config = COALESCE(EXCLUDED.schema_config, public.erp_organisations_registry.schema_config),
           is_active = TRUE,
           updated_at = NOW()`,
        [
          code,
          org.name,
          org.industry,
          org.gstin || null,
          org.city || 'Enterprise HQ',
          JSON.stringify(org.enabledModules ?? []),
          org.schemaConfig ? JSON.stringify(org.schemaConfig) : null,
          org.createdByUserId || null,
          org.createdAt || null,
        ]
      );
    }

    let syncedCoreTable = false;
    const coreCheck = await client.query<{ exists: string | null }>(
      "SELECT to_regclass('public.organisations')::text AS exists"
    );
    if (coreCheck.rows[0]?.exists) {
      await client.query(
        `INSERT INTO public.organisations (organisation_code, legal_name, industry, gstin, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (organisation_code) DO UPDATE SET
           legal_name = EXCLUDED.legal_name,
           industry = EXCLUDED.industry,
           gstin = EXCLUDED.gstin,
           is_active = TRUE,
           updated_at = NOW()`,
        [code, org.name, org.industry, org.gstin || null]
      );
      syncedCoreTable = true;
    }

    await client.query('COMMIT');
    lastConnectionStatus = 'CONNECTED';
    lastConnectionError = undefined;
    return { ok: true, syncedCoreTable };
  } catch (err) {
    if (client) {
      await client.query('ROLLBACK').catch(() => undefined);
    }
    orgRegistryTableReady = false;
    lastConnectionStatus = 'ERROR';
    lastConnectionError = sanitizePgError(err);
    console.warn(`[Dharmendra ERP PG Org Sync Warning] ${lastConnectionError}`);
    return { ok: false, error: lastConnectionError };
  } finally {
    client?.release();
  }
}

/**
 * Performs an independent read-after-write SELECT against PostgreSQL to prove
 * a newly registered organisation actually exists in durable storage before returning 200 OK.
 */
export async function verifyOrganisationInPostgres(orgCode: string): Promise<{
  verified: boolean;
  inRuntimeState: boolean;
  inRegistryTable: boolean;
  error?: string;
}> {
  const pool = getPgPool();
  if (!pool) {
    return { verified: false, inRuntimeState: false, inRegistryTable: false, error: 'DATABASE_URL is not configured.' };
  }
  const code = orgCode.trim().toUpperCase();
  try {
    await ensureRuntimeStateTable(pool);
    await ensureOrgRegistryTable(pool);

    const rtRes = await pool.query<{ found: boolean }>(
      `SELECT EXISTS (
         SELECT 1
         FROM public.erp_runtime_state rs,
              jsonb_array_elements(COALESCE(rs.payload->'organisations', '[]'::jsonb)) AS org_elem
         WHERE rs.state_key = 'primary'
           AND UPPER(COALESCE(org_elem->>'organisation_id', '')) = $1
       ) AS found`,
      [code]
    );
    const inRuntimeState = Boolean(rtRes.rows[0]?.found);

    const regRes = await pool.query<{ found: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM public.erp_organisations_registry WHERE organisation_code = $1 AND is_active = TRUE) AS found',
      [code]
    );
    const inRegistryTable = Boolean(regRes.rows[0]?.found);

    return {
      verified: inRuntimeState && inRegistryTable,
      inRuntimeState,
      inRegistryTable,
    };
  } catch (err) {
    const error = sanitizePgError(err);
    return { verified: false, inRuntimeState: false, inRegistryTable: false, error };
  }
}

let userRegistryTableReady = false;
async function ensureUserRegistryTable(pool: pg.Pool): Promise<void> {
  if (userRegistryTableReady) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.erp_users_registry (
        user_id TEXT PRIMARY KEY,
        organisation_code TEXT NOT NULL,
        email TEXT,
        mobile TEXT,
        full_name TEXT NOT NULL,
        role_template TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        is_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
        is_super_developer BOOLEAN NOT NULL DEFAULT FALSE,
        user_payload JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await pool.query(
      'CREATE INDEX IF NOT EXISTS idx_erp_users_registry_org ON public.erp_users_registry (organisation_code)'
    );
    await pool.query('ALTER TABLE public.erp_users_registry ENABLE ROW LEVEL SECURITY');
    userRegistryTableReady = true;
  } catch (err) {
    userRegistryTableReady = false;
    throw err;
  }
}

export interface PgUserRecord {
  id: string;
  organisation_id: string;
  email?: string;
  mobile?: string;
  name: string;
  roleTemplate: string;
  status: string;
  isSuperAdmin?: boolean;
  isSuperDeveloper?: boolean;
  createdAt?: string;
}

/**
 * Persists an ERP user into public.erp_users_registry inside a FORCE-RLS-safe transaction.
 */
export async function upsertUserToPostgres(
  user: PgUserRecord
): Promise<{ ok: true } | { ok: false; error: string }> {
  const pool = getPgPool();
  if (!pool) return { ok: false, error: 'DATABASE_URL is not configured.' };
  let client: pg.PoolClient | null = null;
  try {
    await ensureUserRegistryTable(pool);
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.is_super_developer', 'true', true)");
    await client.query(
      `INSERT INTO public.erp_users_registry
         (user_id, organisation_code, email, mobile, full_name, role_template, status, is_super_admin, is_super_developer, user_payload, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, COALESCE($11::timestamptz, NOW()), NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         organisation_code = EXCLUDED.organisation_code,
         email = EXCLUDED.email,
         mobile = EXCLUDED.mobile,
         full_name = EXCLUDED.full_name,
         role_template = EXCLUDED.role_template,
         status = EXCLUDED.status,
         is_super_admin = EXCLUDED.is_super_admin,
         is_super_developer = EXCLUDED.is_super_developer,
         user_payload = EXCLUDED.user_payload,
         updated_at = NOW()`,
      [
        user.id,
        user.organisation_id.trim().toUpperCase(),
        user.email ? user.email.toLowerCase() : null,
        user.mobile || null,
        user.name,
        user.roleTemplate,
        user.status,
        Boolean(user.isSuperAdmin),
        Boolean(user.isSuperDeveloper),
        JSON.stringify(user),
        user.createdAt || null,
      ]
    );
    await client.query('COMMIT');
    lastConnectionStatus = 'CONNECTED';
    lastConnectionError = undefined;
    return { ok: true };
  } catch (err) {
    if (client) {
      await client.query('ROLLBACK').catch(() => undefined);
    }
    userRegistryTableReady = false;
    const error = sanitizePgError(err);
    lastConnectionStatus = 'ERROR';
    lastConnectionError = error;
    console.warn(`[Dharmendra ERP PG User Sync Warning] ${error}`);
    return { ok: false, error };
  } finally {
    client?.release();
  }
}

export async function loadUserFromRegistryPostgres<T>(
  userId: string
): Promise<{ status: 'OK'; found: true; user: T } | { status: 'OK'; found: false } | { status: 'ERROR'; error: string }> {
  const pool = getPgPool();
  if (!pool) return { status: 'ERROR', error: 'DATABASE_URL is not configured.' };
  try {
    await ensureUserRegistryTable(pool);
    const res = await pool.query<{ user_payload: T }>(
      'SELECT user_payload FROM public.erp_users_registry WHERE user_id = $1 LIMIT 1',
      [userId]
    );
    lastConnectionStatus = 'CONNECTED';
    lastConnectionError = undefined;
    if (!res.rows[0]?.user_payload) {
      return { status: 'OK', found: false };
    }
    return { status: 'OK', found: true, user: res.rows[0].user_payload };
  } catch (err) {
    userRegistryTableReady = false;
    const error = sanitizePgError(err);
    lastConnectionStatus = 'ERROR';
    lastConnectionError = error;
    return { status: 'ERROR', error };
  }
}

export async function verifyUserInPostgres(
  userId: string,
  orgCode: string
): Promise<{ verified: boolean; inRuntimeState: boolean; inRegistryTable: boolean; error?: string }> {
  const pool = getPgPool();
  if (!pool) {
    return { verified: false, inRuntimeState: false, inRegistryTable: false, error: 'DATABASE_URL is not configured.' };
  }
  const cleanOrg = orgCode.trim().toUpperCase();
  try {
    await ensureRuntimeStateTable(pool);
    await ensureUserRegistryTable(pool);
    const rtRes = await pool.query<{ found: boolean }>(
      `SELECT EXISTS (
         SELECT 1
         FROM public.erp_runtime_state rs,
              jsonb_array_elements(COALESCE(rs.payload->'users', '[]'::jsonb)) AS u_elem
         WHERE rs.state_key = 'primary'
           AND COALESCE(u_elem->>'id', '') = $1
           AND UPPER(COALESCE(u_elem->>'organisation_id', '')) = $2
       ) AS found`,
      [userId, cleanOrg]
    );
    const regRes = await pool.query<{ found: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM public.erp_users_registry WHERE user_id = $1 AND organisation_code = $2) AS found',
      [userId, cleanOrg]
    );
    const inRuntimeState = Boolean(rtRes.rows[0]?.found);
    const inRegistryTable = Boolean(regRes.rows[0]?.found);
    return { verified: inRuntimeState && inRegistryTable, inRuntimeState, inRegistryTable };
  } catch (err) {
    return {
      verified: false,
      inRuntimeState: false,
      inRegistryTable: false,
      error: sanitizePgError(err),
    };
  }
}

export interface PgListedOrganisation {
  organisation_id: string;
  name: string;
  industry: string;
  city: string;
  enabledModules: string[];
}

/**
 * Reads active organisations directly from Supabase PostgreSQL tables
 * (erp_organisations_registry merged with public.organisations if present).
 * Never injects demo organisations such as ORG-DEMO unless explicitly stored in PostgreSQL.
 */
export async function listOrganisationsFromPostgres(): Promise<
  | { ok: true; organisations: PgListedOrganisation[]; sourceTable: string }
  | { ok: false; error: string }
> {
  const pool = getPgPool();
  if (!pool) return { ok: false, error: 'DATABASE_URL is not configured.' };
  let client: pg.PoolClient | null = null;
  try {
    await ensureOrgRegistryTable(pool);
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.is_super_developer', 'true', true)");

    const byCode = new Map<string, PgListedOrganisation>();
    let sourceTable = 'public.erp_organisations_registry';

    const regRes = await client.query<{
      organisation_code: string;
      legal_name: string;
      industry: string;
      city: string | null;
      enabled_modules: unknown;
    }>(
      `SELECT organisation_code, legal_name, industry, city, enabled_modules
       FROM public.erp_organisations_registry
       WHERE is_active = TRUE
       ORDER BY created_at ASC, organisation_code ASC`
    );
    for (const row of regRes.rows) {
      const code = String(row.organisation_code || '').trim().toUpperCase();
      if (!code) continue;
      byCode.set(code, {
        organisation_id: code,
        name: row.legal_name,
        industry: row.industry,
        city: row.city || 'Enterprise HQ',
        enabledModules: Array.isArray(row.enabled_modules)
          ? row.enabled_modules.map((m) => String(m))
          : [],
      });
    }

    const coreCheck = await client.query<{ exists: string | null }>(
      "SELECT to_regclass('public.organisations')::text AS exists"
    );
    if (coreCheck.rows[0]?.exists) {
      sourceTable = 'public.erp_organisations_registry+public.organisations';
      const coreRes = await client.query<{
        organisation_code: string;
        legal_name: string;
        industry: string;
      }>(
        `SELECT organisation_code, legal_name, industry
         FROM public.organisations
         WHERE is_active = TRUE
         ORDER BY created_at ASC, organisation_code ASC`
      );
      for (const row of coreRes.rows) {
        const code = String(row.organisation_code || '').trim().toUpperCase();
        if (!code || byCode.has(code)) continue;
        byCode.set(code, {
          organisation_id: code,
          name: row.legal_name,
          industry: row.industry,
          city: 'Enterprise HQ',
          enabledModules: [],
        });
      }
    }

    await client.query('COMMIT');
    lastConnectionStatus = 'CONNECTED';
    lastConnectionError = undefined;
    lastVerifiedAtIso = new Date().toISOString();
    return { ok: true, organisations: Array.from(byCode.values()), sourceTable };
  } catch (err) {
    if (client) {
      await client.query('ROLLBACK').catch(() => undefined);
    }
    orgRegistryTableReady = false;
    const error = sanitizePgError(err);
    lastConnectionStatus = 'ERROR';
    lastConnectionError = error;
    return { ok: false, error };
  } finally {
    client?.release();
  }
}
