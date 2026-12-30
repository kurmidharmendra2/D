import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { createExpressApp, ensureAppReady } from './app.ts';
import { clearEnvCache, validateDatabaseUrl } from './envConfig.ts';
import { initializeErpStore, resetStoreCacheForTests } from './erpStore.ts';
import { classifyServerError, formatSanitizedDbConfigIssues, sanitizeErrorForLog } from './apiResponse.ts';
import { buildFoundationsStatusReport } from './foundationEngine.ts';
import {
  buildExplicitClientConfig,
  checkPostgresHealth,
  classifyPgErrorCategory,
  extractPgErrorDiagnostic,
  getPostgresSchemaCheck,
  PG_DRIVER_NAME,
  PG_DRIVER_VERSION,
  PgDiagnosticError,
} from './pgAdapter.ts';
import {
  extractApiErrorMessage,
  parseApiResponse,
  toSafeErrorText,
} from '../src/utils/safeFetchJson.ts';

function readFileHashIfExists(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function runVercelSimSubprocess(envOverrides: Record<string, string>, urlPath: string): {
  status: number;
  body: string;
} {
  const script = `
    import { EventEmitter } from 'node:events';
    import handler from './dist-server/api-app.js';
    const req = Object.assign(new EventEmitter(), {
      method: 'GET',
      url: ${JSON.stringify(urlPath)},
      originalUrl: ${JSON.stringify(urlPath)},
      headers: { host: 'example.vercel.app' },
      query: ${JSON.stringify(urlPath.includes('checkDb=1') ? { checkDb: '1' } : {})},
    });
    let body = '';
    const res = Object.assign(new EventEmitter(), {
      statusCode: 200,
      headersSent: false,
      _headers: {},
      setHeader(k, v) { this._headers[String(k).toLowerCase()] = v; },
      getHeader(k) { return this._headers[String(k).toLowerCase()]; },
      removeHeader(k) { delete this._headers[String(k).toLowerCase()]; },
      writeHead(s, h) { this.statusCode = s; if (h) Object.entries(h).forEach(([k, v]) => this.setHeader(k, v)); },
      write(chunk) { body += chunk?.toString?.() ?? ''; },
      end(chunk) {
        if (chunk) body += chunk?.toString?.() ?? '';
        this.headersSent = true;
        process.stdout.write(JSON.stringify({ status: this.statusCode, body }));
        this.emit('finish');
      },
    });
    await handler(req, res);
  `;
  const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, ...envOverrides },
    encoding: 'utf8',
    timeout: 15_000,
  });
  // Extract the trailing JSON emitted to stdout (ignore startup info logs)
  const lastBrace = stdout.lastIndexOf('{"status":');
  assert(lastBrace >= 0, `Expected JSON simulation output, got: ${stdout}`);
  return JSON.parse(stdout.slice(lastBrace)) as { status: number; body: string };
}

async function main() {
  const liveStorePath = path.resolve(process.cwd(), 'server', 'data', 'erp-store.json');
  const liveStoreHashBefore = readFileHashIfExists(liveStorePath);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-invalid-resp-test-'));
  const origEnv = { ...process.env };
  let passed = 0;

  // 1. classifyServerError & sanitizeErrorForLog checks
  const sslErr = classifyServerError({ code: 'SELF_SIGNED_CERT_IN_CHAIN', message: 'self signed cert' });
  assert.equal(sslErr.status, 503);
  assert.equal(sslErr.code, 'DB_SSL_ERROR');

  const authErr = classifyServerError({ code: '28P01', message: 'password authentication failed for user postgres' });
  assert.equal(authErr.status, 503);
  assert.equal(authErr.code, 'DB_AUTH_FAILED');

  const tableErr = classifyServerError({ code: '42P01', message: 'relation "public.erp_runtime_state" does not exist' });
  assert.equal(tableErr.status, 503);
  assert.equal(tableErr.code, 'DB_SCHEMA_MISSING');

  const bigErr = classifyServerError({ type: 'entity.too.large', status: 413 });
  assert.equal(bigErr.status, 413);
  assert.equal(bigErr.code, 'PAYLOAD_TOO_LARGE');

  const dbConfigErr = classifyServerError(
    new Error('[FATAL DB CONFIG ERROR] DATABASE_URL is invalid (host=base): placeholder host')
  );
  assert.equal(dbConfigErr.status, 503);
  assert.equal(dbConfigErr.code, 'DB_CONFIG_INVALID');

  const enotfoundBaseErr = classifyServerError(new Error('getaddrinfo ENOTFOUND base'));
  assert.equal(enotfoundBaseErr.status, 503);
  assert.equal(enotfoundBaseErr.code, 'DB_CONFIG_INVALID');

  const sanitized = sanitizeErrorForLog(
    new Error('connect fail postgresql://postgres:supersecret@db.host:5432/postgres Bearer abc.def.ghi')
  );
  assert(!sanitized.includes('supersecret'), 'Password must be redacted from logs');
  assert(sanitized.includes('[REDACTED_DATABASE_URL]'), 'DB URL must be redacted');

  // 1b. Strict DATABASE_URL validation & placeholder host ("base") detection
  const baseHost = validateDatabaseUrl('postgresql://postgres:secretpass@base:5432/postgres');
  assert.equal(baseHost.configured, true);
  assert.equal(baseHost.valid, false);
  assert.equal(baseHost.hostname, 'base');
  assert(baseHost.issues.some((i) => i.includes('placeholder host')), 'Must detect "base" as placeholder host');

  const bareBase = validateDatabaseUrl('postgres://base');
  assert.equal(bareBase.valid, false);
  assert.equal(bareBase.hostname, 'base');
  assert.equal(bareBase.hasUsername, false);
  assert.equal(bareBase.hasPassword, false);

  const placeholderPwd = validateDatabaseUrl(
    'postgresql://postgres:[YOUR-PASSWORD]@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true'
  );
  assert.equal(placeholderPwd.valid, false);
  assert.equal(placeholderPwd.isPooler, true);
  assert(placeholderPwd.issues.some((i) => i.includes('placeholder password')));

  const keyPrefix = validateDatabaseUrl('DATABASE_URL=postgresql://u:p@db.ref.supabase.co:5432/postgres');
  assert.equal(keyPrefix.valid, false);
  assert(keyPrefix.issues.some((i) => i.includes('environment key prefix')));

  const validPooler = validateDatabaseUrl(
    'postgresql://postgres.projref:p%40ss%23word@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require'
  );
  assert.equal(validPooler.configured, true);
  assert.equal(validPooler.valid, true);
  assert.equal(validPooler.protocol, 'postgresql:');
  assert.equal(validPooler.hostname, 'aws-1-eu-west-1.pooler.supabase.com');
  assert.equal(validPooler.port, 6543);
  assert.equal(validPooler.database, 'postgres');
  assert.equal(validPooler.hasUsername, true);
  assert.equal(validPooler.hasPassword, true);
  assert.equal(validPooler.isPooler, true);
  assert.equal(validPooler.sslModeParam, 'require');
  assert(!JSON.stringify(validPooler).includes('p%40ss'), 'Diagnostics must never expose password');
  assert(!JSON.stringify(validPooler).includes('projref'), 'Diagnostics must never expose username');

  // 1c. Original PostgreSQL exception preservation, classification, and secret redaction
  const savedDbUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL =
    'postgresql://postgres.secretprojref:SuperSecret!Pass@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require';
  clearEnvCache();
  try {
    // AggregateError with empty message & nested ENETUNREACH / ECONNREFUSED
    const aggErr = new AggregateError(
      [
        Object.assign(new Error('connect ENETUNREACH 2406:da12::1:6543'), { code: 'ENETUNREACH' }),
        Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:6543'), { code: 'ECONNREFUSED' }),
      ],
      ''
    );
    const aggDiag = extractPgErrorDiagnostic(aggErr, 'unit_agg', 'diag-agg-1');
    assert.equal(aggDiag.errorId, 'diag-agg-1');
    assert.equal(aggDiag.name, 'AggregateError');
    assert.equal(aggDiag.category, 'NETWORK');
    assert.equal(aggDiag.code, 'ENETUNREACH');
    assert.equal(aggDiag.nestedErrors?.length, 2);
    assert.equal(aggDiag.driver.name, PG_DRIVER_NAME);
    assert.equal(aggDiag.driver.version, PG_DRIVER_VERSION);
    assert.equal(aggDiag.poolerUsernameHasProjectRef, true);
    assert.equal(aggDiag.ssl.enabled, true);
    const aggClassified = classifyServerError(new PgDiagnosticError('wrapped', aggDiag, aggErr));
    assert.equal(aggClassified.code, 'DB_NETWORK_ERROR');
    assert.equal(aggClassified.status, 503);

    // Nested cause SSL error
    const sslCauseErr = new Error('Connection failed', {
      cause: Object.assign(new Error('self signed certificate in certificate chain'), {
        code: 'SELF_SIGNED_CERT_IN_CHAIN',
      }),
    });
    const sslDiag = extractPgErrorDiagnostic(sslCauseErr, 'unit_ssl');
    assert.equal(sslDiag.category, 'SSL');
    assert.equal(sslDiag.causeCode, 'SELF_SIGNED_CERT_IN_CHAIN');
    assert.ok(sslDiag.causeMessage?.includes('self signed certificate'));
    assert.equal(classifyServerError(new PgDiagnosticError('wrapped', sslDiag, sslCauseErr)).code, 'DB_SSL_ERROR');

    // Supavisor XX000 Tenant or user not found
    const tenantErr = Object.assign(new Error('Tenant or user not found'), { code: 'XX000' });
    const tenantDiag = extractPgErrorDiagnostic(tenantErr, 'unit_tenant');
    assert.equal(tenantDiag.category, 'AUTHENTICATION');
    assert.equal(tenantDiag.code, 'XX000');
    assert.equal(classifyServerError(new PgDiagnosticError('wrapped', tenantDiag, tenantErr)).code, 'DB_TENANT_NOT_FOUND');

    // 28P01 Password authentication failed
    const pwdErr = Object.assign(new Error('password authentication failed for user "postgres.secretprojref"'), {
      code: '28P01',
    });
    const pwdDiag = extractPgErrorDiagnostic(pwdErr, 'unit_pwd');
    assert.equal(pwdDiag.category, 'AUTHENTICATION');
    assert.equal(pwdDiag.code, '28P01');
    assert.equal(classifyServerError(new PgDiagnosticError('wrapped', pwdDiag, pwdErr)).code, 'DB_AUTH_FAILED');

    // ETIMEDOUT
    const timeoutErr = Object.assign(new Error('Connection terminated due to connection timeout'), {
      code: 'ETIMEDOUT',
    });
    const timeoutDiag = extractPgErrorDiagnostic(timeoutErr, 'unit_timeout');
    assert.equal(timeoutDiag.category, 'TIMEOUT');
    assert.equal(classifyServerError(new PgDiagnosticError('wrapped', timeoutDiag, timeoutErr)).code, 'DB_TIMEOUT');

    // ENOTFOUND non-base vs ENOTFOUND base
    const realDnsErr = Object.assign(new Error('getaddrinfo ENOTFOUND aws-1-eu-west-1.pooler.supabase.com'), {
      code: 'ENOTFOUND',
    });
    const realDnsDiag = extractPgErrorDiagnostic(realDnsErr, 'unit_dns');
    assert.equal(realDnsDiag.category, 'DNS');
    assert.equal(classifyServerError(new PgDiagnosticError('wrapped', realDnsDiag, realDnsErr)).code, 'DB_DNS_ERROR');
    assert.equal(classifyPgErrorCategory('ENOTFOUND', null, 'getaddrinfo ENOTFOUND base'), 'DNS');
    assert.equal(classifyServerError(new Error('getaddrinfo ENOTFOUND base')).code, 'DB_CONFIG_INVALID');

    // Secret redaction inside diagnostic payload
    const leakyErr = new Error(
      'fail postgresql://postgres.secretprojref:SuperSecret!Pass@aws-1-eu-west-1.pooler.supabase.com:6543/postgres password=SuperSecret!Pass Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig1234'
    );
    const leakyDiag = extractPgErrorDiagnostic(leakyErr, 'unit_redact');
    const serialized = JSON.stringify(leakyDiag);
    assert(!serialized.includes('SuperSecret!Pass'), 'Diagnostic must never leak DB password');
    assert(!serialized.includes('secretprojref'), 'Diagnostic must never leak pooler username/project ref');
    assert(!serialized.includes('eyJhbGciOi'), 'Diagnostic must never leak JWT tokens');
    assert(serialized.includes('[REDACTED_DATABASE_URL]'), 'Diagnostic must redact DATABASE_URL');
  } finally {
    if (savedDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = savedDbUrl;
    clearEnvCache();
  }
  passed++;

  // 2. parseApiResponse checks for HTML 500/502/504/404, empty body, valid JSON
  const html500 = await parseApiResponse(
    new Response('<!DOCTYPE html><html><body>500 FUNCTION_INVOCATION_FAILED</body></html>', {
      status: 500,
      headers: { 'content-type': 'text/html' },
    })
  );
  assert.equal(html500.ok, false);
  assert.equal(html500.success, false);
  assert.equal(html500.code, 'SERVICE_UNAVAILABLE');
  assert(!html500.error!.includes('<html'), 'Must not leak raw HTML');

  const genericHtml500 = await parseApiResponse(
    new Response('<!DOCTYPE html><html><body>Internal Error</body></html>', {
      status: 500,
      headers: { 'content-type': 'text/html' },
    })
  );
  assert.equal(genericHtml500.code, 'UNEXPECTED_HTML_RESPONSE');
  assert(!genericHtml500.error!.includes('<html'), 'Must not leak raw HTML');

  const html504 = await parseApiResponse(
    new Response('FUNCTION_INVOCATION_TIMEOUT', { status: 504, headers: { 'content-type': 'text/plain' } })
  );
  assert.equal(html504.code, 'GATEWAY_TIMEOUT');

  const html404 = await parseApiResponse(
    new Response('<!doctype html><html></html>', { status: 404, headers: { 'content-type': 'text/html' } })
  );
  assert.equal(html404.code, 'ENDPOINT_NOT_FOUND');

  const empty500 = await parseApiResponse(new Response('', { status: 500 }));
  assert.equal(empty500.code, 'EMPTY_RESPONSE');

  const jsonErr = await parseApiResponse(
    new Response(
      JSON.stringify({
        ok: false,
        success: false,
        error: { code: 'DB_UNAVAILABLE', message: 'DB down', errorId: 'err-123' },
      }),
      {
        status: 503,
        headers: { 'content-type': 'application/json' },
      }
    )
  );
  assert.equal(jsonErr.code, 'DB_UNAVAILABLE');
  assert.equal(jsonErr.error, 'DB down');
  assert.equal(jsonErr.errorId, 'err-123');
  assert.equal(jsonErr.errorDetail?.errorId, 'err-123');

  // Guard against React error #31: structured error object on HTTP 200 ok:true must still normalize to string
  const okWithObjErr = await parseApiResponse(
    new Response(
      JSON.stringify({
        ok: true,
        success: true,
        error: { code: 'PARTIAL_FAILURE', message: 'Partial sync warning', errorId: 'err-200' },
      }),
      {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }
    )
  );
  assert.equal(typeof okWithObjErr.error, 'string');
  assert.equal(okWithObjErr.error, 'Partial sync warning');
  assert.equal(okWithObjErr.errorDetail?.errorId, 'err-200');
  assert.equal(
    toSafeErrorText({ code: 'SERVER_CONFIG_ERROR', message: 'Config incomplete', errorId: 'cfg-1' }),
    'Config incomplete'
  );
  assert.equal(
    extractApiErrorMessage({ code: 'SERVER_ERROR', message: 'Bare object error', errorId: 'bare-1' }),
    'Bare object error'
  );

  const malformedJson = await parseApiResponse(
    new Response('{not-valid-json', {
      status: 502,
      headers: { 'content-type': 'application/json' },
    })
  );
  assert.equal(malformedJson.ok, false);
  assert.equal(malformedJson.code, 'SERVICE_UNAVAILABLE');

  const empty204 = await parseApiResponse(new Response(null, { status: 204 }));
  assert.equal(empty204.ok, true);
  assert.equal(empty204.success, true);

  const auth401 = await parseApiResponse(new Response('Unauthorized', { status: 401 }));
  assert.equal(auth401.code, 'AUTH_REQUIRED');

  const forbid403 = await parseApiResponse(new Response('Forbidden', { status: 403 }));
  assert.equal(forbid403.code, 'FORBIDDEN');
  passed++;

  // 3. Vercel serverless bundle failure-mode JSON safety (if dist-server/api-app.js exists)
  if (fs.existsSync(path.resolve(process.cwd(), 'dist-server', 'api-app.js'))) {
    const dbDown = runVercelSimSubprocess(
      {
        VERCEL: '1',
        NODE_ENV: 'production',
        APP_ENV: 'production',
        STRICT_PRODUCTION_SECRETS: 'false',
        DATABASE_URL: 'postgresql://user:secret@db.unreachable.invalid:5432/postgres',
        SESSION_SECRET: 'test-session-secret-0123456789abcdef',
        BACKUP_ENCRYPTION_KEY: 'test-backup-secret-0123456789abcdef',
        ERP_DATA_DIR: path.join(tmpDir, 'vercel-db-down'),
      },
      '/api/auth/organisations'
    );
    assert.equal(dbDown.status, 503, `Expected 503 JSON for unreachable DB, got ${dbDown.status}: ${dbDown.body}`);
    const dbDownJson = JSON.parse(dbDown.body) as {
      ok: boolean;
      success: boolean;
      code: string;
      error: { code: string; message: string; errorId: string };
    };
    assert.equal(dbDownJson.ok, false);
    assert.equal(dbDownJson.success, false);
    assert.equal(dbDownJson.code, 'DB_DNS_ERROR');
    assert.equal(dbDownJson.error.code, 'DB_DNS_ERROR');
    assert.equal(typeof dbDownJson.error.message, 'string');
    assert.ok(dbDownJson.error.errorId);
    assert(!dbDown.body.includes('secret'), 'Must never leak DB password');

    const loopbackSim = runVercelSimSubprocess(
      {
        VERCEL: '1',
        NODE_ENV: 'production',
        APP_ENV: 'production',
        STRICT_PRODUCTION_SECRETS: 'false',
        DATABASE_URL: 'postgresql://user:secret@127.0.0.1:1/postgres',
        SESSION_SECRET: 'test-session-secret-0123456789abcdef',
        BACKUP_ENCRYPTION_KEY: 'test-backup-secret-0123456789abcdef',
        ERP_DATA_DIR: path.join(tmpDir, 'vercel-loopback'),
      },
      '/api/auth/organisations'
    );
    assert.equal(loopbackSim.status, 503);
    const loopbackJson = JSON.parse(loopbackSim.body) as { code: string };
    assert.equal(loopbackJson.code, 'DB_CONFIG_INVALID');
    assert(!loopbackSim.body.includes('secret'), 'Must never leak DB password');
    passed++;

    const healthCheck = runVercelSimSubprocess(
      {
        VERCEL: '1',
        NODE_ENV: 'production',
        APP_ENV: 'production',
        STRICT_PRODUCTION_SECRETS: 'false',
        DATABASE_URL: 'postgresql://user:Sup3rUniquePwd99@db.unreachable.invalid:5432/postgres',
        SESSION_SECRET: 'test-session-secret-0123456789abcdef',
        BACKUP_ENCRYPTION_KEY: 'test-backup-secret-0123456789abcdef',
        ERP_DATA_DIR: path.join(tmpDir, 'vercel-health'),
      },
      '/api/health?checkDb=1'
    );
    assert.equal(healthCheck.status, 200);
    const healthJson = JSON.parse(healthCheck.body) as {
      ok: boolean;
      success: boolean;
      postgres: string;
      driver?: { name: string; version: string };
      ssl?: { enabled: boolean; rejectUnauthorized: boolean | null };
      postgresDiagnostic?: { category: string; code: string | null; errorId: string };
      schema?: { checked: boolean };
    };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.success, true);
    assert.equal(healthJson.postgres, 'CONNECTION_ERROR');
    assert.equal(healthJson.driver?.name, 'pg');
    assert.ok(healthJson.driver?.version);
    assert.equal(healthJson.ssl?.enabled, true);
    assert.equal(healthJson.postgresDiagnostic?.category, 'DNS');
    assert.ok(healthJson.postgresDiagnostic?.errorId);
    assert.equal(healthJson.schema?.checked, false);
    assert(!healthCheck.body.includes('Sup3rUniquePwd99'), 'Health diagnostic must never leak DB password');
    passed++;

    const strictMissing = runVercelSimSubprocess(
      {
        VERCEL: '1',
        NODE_ENV: 'production',
        APP_ENV: 'production',
        STRICT_PRODUCTION_SECRETS: 'true',
        DATABASE_URL: '',
        SESSION_SECRET: '',
        BACKUP_ENCRYPTION_KEY: '',
        ERP_DATA_DIR: path.join(tmpDir, 'vercel-strict'),
      },
      '/api/auth/organisations'
    );
    assert.equal(strictMissing.status, 503);
    const strictJson = JSON.parse(strictMissing.body) as { ok: boolean; success: boolean; code: string };
    assert.equal(strictJson.ok, false);
    assert.equal(strictJson.success, false);
    assert.equal(strictJson.code, 'SERVER_CONFIG_ERROR');
    passed++;

    const baseHostSim = runVercelSimSubprocess(
      {
        VERCEL: '1',
        NODE_ENV: 'production',
        APP_ENV: 'production',
        STRICT_PRODUCTION_SECRETS: 'false',
        DATABASE_URL: 'postgresql://postgres:supersecret_db_pw@base:5432/postgres',
        SESSION_SECRET: 'test-session-secret-0123456789abcdef',
        BACKUP_ENCRYPTION_KEY: 'test-backup-secret-0123456789abcdef',
        ERP_DATA_DIR: path.join(tmpDir, 'vercel-base-host'),
      },
      '/api/auth/organisations'
    );
    assert.equal(baseHostSim.status, 503, `Expected 503 DB_CONFIG_INVALID for host "base", got ${baseHostSim.status}: ${baseHostSim.body}`);
    const baseHostJson = JSON.parse(baseHostSim.body) as {
      ok: boolean;
      success: boolean;
      code: string;
      error: { code: string; message: string; errorId: string };
    };
    assert.equal(baseHostJson.ok, false);
    assert.equal(baseHostJson.success, false);
    assert.equal(baseHostJson.code, 'DB_CONFIG_INVALID');
    assert.equal(baseHostJson.error.code, 'DB_CONFIG_INVALID');
    assert.ok(baseHostJson.error.errorId);
    assert(!baseHostSim.body.includes('supersecret_db_pw'), 'Must never leak DB password');

    const baseHealthSim = runVercelSimSubprocess(
      {
        VERCEL: '1',
        NODE_ENV: 'production',
        APP_ENV: 'production',
        STRICT_PRODUCTION_SECRETS: 'false',
        DATABASE_URL: 'postgresql://postgres:supersecret_db_pw@base:5432/postgres',
        SESSION_SECRET: 'test-session-secret-0123456789abcdef',
        BACKUP_ENCRYPTION_KEY: 'test-backup-secret-0123456789abcdef',
        ERP_DATA_DIR: path.join(tmpDir, 'vercel-base-health'),
      },
      '/api/health?checkDb=1'
    );
    assert.equal(baseHealthSim.status, 200);
    assert(!baseHealthSim.body.includes('supersecret_db_pw'), 'Health must never leak DB password');
    const baseHealthJson = JSON.parse(baseHealthSim.body) as {
      ok: boolean;
      success: boolean;
      postgres: string;
      persistenceMode: string;
      databaseConfig: { configured: boolean; valid: boolean; hostname: string | null; issues: string[] };
    };
    assert.equal(baseHealthJson.ok, true);
    assert.equal(baseHealthJson.postgres, 'CONNECTION_ERROR');
    assert.equal(baseHealthJson.persistenceMode, 'POSTGRES_CONFIG_INVALID');
    assert.equal(baseHealthJson.databaseConfig.configured, true);
    assert.equal(baseHealthJson.databaseConfig.valid, false);
    assert.equal(baseHealthJson.databaseConfig.hostname, 'base');
    assert(baseHealthJson.databaseConfig.issues.length > 0);

    const vercelNoDbOrgs = runVercelSimSubprocess(
      {
        VERCEL: '1',
        VERCEL_ENV: 'production',
        NODE_ENV: 'production',
        APP_ENV: 'production',
        STRICT_PRODUCTION_SECRETS: 'false',
        DATABASE_URL: '',
        SESSION_SECRET: 'test-session-secret-0123456789abcdef',
        BACKUP_ENCRYPTION_KEY: 'test-backup-secret-0123456789abcdef',
        ERP_DATA_DIR: path.join(tmpDir, 'vercel-no-db'),
      },
      '/api/auth/organisations'
    );
    assert.equal(vercelNoDbOrgs.status, 503);
    assert(!vercelNoDbOrgs.body.includes('ORG-DEMO'), 'Production must NEVER return ORG-DEMO');
    const vercelNoDbOrgsJson = JSON.parse(vercelNoDbOrgs.body) as {
      code: string;
      storageMode?: string;
      knownOrganisations?: unknown;
    };
    assert.equal(vercelNoDbOrgsJson.code, 'DATABASE_NOT_CONFIGURED');
    assert.notEqual(vercelNoDbOrgsJson.storageMode, 'LOCAL_DEV_STORE');
    assert.equal(vercelNoDbOrgsJson.knownOrganisations, undefined);

    const vercelNoDbHealth = runVercelSimSubprocess(
      {
        VERCEL: '1',
        VERCEL_ENV: 'production',
        NODE_ENV: 'production',
        APP_ENV: 'production',
        STRICT_PRODUCTION_SECRETS: 'false',
        DATABASE_URL: '',
        SESSION_SECRET: 'test-session-secret-0123456789abcdef',
        BACKUP_ENCRYPTION_KEY: 'test-backup-secret-0123456789abcdef',
        ERP_DATA_DIR: path.join(tmpDir, 'vercel-no-db-health'),
      },
      '/api/health'
    );
    assert.equal(vercelNoDbHealth.status, 200);
    const vercelNoDbHealthJson = JSON.parse(vercelNoDbHealth.body) as {
      storageMode: string;
      persistenceMode: string;
      pgVerified: boolean;
    };
    assert.equal(vercelNoDbHealthJson.storageMode, 'VERCEL_MISSING_DATABASE_URL');
    assert.equal(vercelNoDbHealthJson.persistenceMode, 'VERCEL_MISSING_DATABASE_URL');
    assert.equal(vercelNoDbHealthJson.pgVerified, false);

    // Confirm unverified DB URL NEVER claims SUPABASE_POSTGRESQL
    const unverifiedHealth = runVercelSimSubprocess(
      {
        VERCEL: '1',
        VERCEL_ENV: 'production',
        NODE_ENV: 'production',
        APP_ENV: 'production',
        STRICT_PRODUCTION_SECRETS: 'false',
        DATABASE_URL: 'postgresql://user:secret@db.unreachable.invalid:5432/postgres',
        SESSION_SECRET: 'test-session-secret-0123456789abcdef',
        BACKUP_ENCRYPTION_KEY: 'test-backup-secret-0123456789abcdef',
        ERP_DATA_DIR: path.join(tmpDir, 'vercel-unverified-health'),
      },
      '/api/health'
    );
    assert.equal(unverifiedHealth.status, 200);
    const unverifiedHealthJson = JSON.parse(unverifiedHealth.body) as {
      storageMode: string;
      pgVerified: boolean;
    };
    assert.notEqual(unverifiedHealthJson.storageMode, 'SUPABASE_POSTGRESQL');
    assert.equal(unverifiedHealthJson.pgVerified, false);
    passed++;
  }

  // 4. Full local Express end-to-end tests in isolated ERP_DATA_DIR
  process.env.ERP_DATA_DIR = tmpDir;
  process.env.NODE_ENV = 'test';
  process.env.APP_ENV = 'test';
  process.env.VERCEL = '0';
  process.env.DATABASE_URL = '';
  process.env.GEMINI_API_KEY = '';
  process.env.STRICT_PRODUCTION_SECRETS = 'false';
  process.env.SESSION_SECRET = 'isolated-test-session-secret-0123456789abcdef';
  process.env.BACKUP_ENCRYPTION_KEY = 'isolated-test-backup-key-0123456789abcdef';
  clearEnvCache();
  resetStoreCacheForTests();
  await initializeErpStore();
  await ensureAppReady();

  const app = createExpressApp();
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 4a. Malformed JSON returns 400 JSON (NO HTML, NO stack trace!)
    const badJsonRes = await fetch(`${baseUrl}/api/auth/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad json',
    });
    assert.equal(badJsonRes.status, 400);
    assert((badJsonRes.headers.get('content-type') || '').includes('application/json'));
    const badJsonText = await badJsonRes.text();
    assert(!badJsonText.includes('<!DOCTYPE'), 'Malformed JSON must not return HTML');
    assert(!badJsonText.includes('node_modules'), 'Malformed JSON must not expose stack traces');
    const badJson = JSON.parse(badJsonText) as {
      ok: boolean;
      success: boolean;
      code: string;
      error: { code: string; message: string; errorId: string };
    };
    assert.equal(badJson.ok, false);
    assert.equal(badJson.success, false);
    assert.equal(badJson.code, 'INVALID_JSON');
    assert.equal(badJson.error.code, 'INVALID_JSON');
    assert.ok(badJson.error.errorId);
    passed++;

    // 4b. Unknown API endpoint returns 404 JSON (NO Vite HTML)
    const notFoundRes = await fetch(`${baseUrl}/api/nonexistent-check`);
    assert.equal(notFoundRes.status, 404);
    assert((notFoundRes.headers.get('content-type') || '').includes('application/json'));
    const notFoundJson = (await notFoundRes.json()) as {
      ok: boolean;
      success: boolean;
      code: string;
      error: { code: string; message: string; errorId: string };
    };
    assert.equal(notFoundJson.ok, false);
    assert.equal(notFoundJson.success, false);
    assert.equal(notFoundJson.code, 'NOT_FOUND');
    assert.equal(notFoundJson.error.code, 'NOT_FOUND');
    assert.ok(notFoundJson.error.errorId);
    passed++;

    // 4c. Health endpoint standardized JSON
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      success: boolean;
      data: unknown;
      message: string;
      persistenceMode: string;
      databaseConfig?: { configured: boolean; valid: boolean; hostname: string | null };
    };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.success, true);
    assert.ok('data' in healthJson);
    assert.equal(typeof healthJson.message, 'string');
    assert.equal(healthJson.persistenceMode, 'LOCAL_DEV_STORE');
    assert.ok(healthJson.databaseConfig, 'Health response must include safe databaseConfig diagnostics');
    assert.equal(healthJson.databaseConfig?.configured, false);
    assert.equal(healthJson.databaseConfig?.valid, false);
    passed++;

    // 4d. Bootstrap root + login + org register + org retrieve + direct create user + user retrieve + AI + logout + fresh login
    const bootRes = await fetch(`${baseUrl}/api/root-auth/bootstrap-claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        name: 'Root E2E',
        email: 'roote2e@example.com',
        password: 'StrongRoot!2026#Verify',
      }),
    });
    assert.equal(bootRes.status, 201);

    const loginRes = await fetch(`${baseUrl}/api/root-auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        identifier: 'roote2e@example.com',
        password: 'StrongRoot!2026#Verify',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = (await loginRes.json()) as { ok: boolean; success: boolean; token: string };
    assert.equal(loginJson.success, true);
    const token = loginJson.token;

    const orgRes = await fetch(`${baseUrl}/api/erp/organisations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        organisation_id: 'ORG-RESP-01',
        name: 'Response Verified Pharma Ltd.',
        industry: 'Pharmaceuticals & Healthcare',
        city: 'Indore',
        enabledModules: ['dashboard', 'mm', 'wm', 'admin'],
        adminName: 'Org Admin One',
        adminEmail: 'orgadmin1@example.com',
        adminPassword: 'Ad12@34!',
      }),
    });
    assert.equal(orgRes.status, 200);
    const orgJson = (await orgRes.json()) as { ok: boolean; success: boolean };
    assert.equal(orgJson.success, true);

    const orgListRes = await fetch(`${baseUrl}/api/auth/organisations`);
    assert.equal(orgListRes.status, 200);
    const orgListJson = (await orgListRes.json()) as {
      ok: boolean;
      success: boolean;
      knownOrganisations: Array<{ organisation_id: string }>;
    };
    assert(orgListJson.knownOrganisations.some((o) => o.organisation_id === 'ORG-RESP-01'));

    const userRes = await fetch(`${baseUrl}/api/erp/users/direct-create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        orgId: 'ORG-RESP-01',
        name: 'Operator Verified',
        email: 'operator1@example.com',
        department: 'Quality Control & QA',
        roleTemplate: 'QA_QC_LEAD',
        password: 'Op12@34!',
      }),
    });
    assert.equal(userRes.status, 200);
    const userJson = (await userRes.json()) as { ok: boolean; success: boolean };
    assert.equal(userJson.success, true);

    const usersListRes = await fetch(`${baseUrl}/api/erp/users?orgId=ORG-RESP-01`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(usersListRes.status, 200);
    const usersListJson = (await usersListRes.json()) as { users: Array<{ email?: string }> };
    assert(usersListJson.users.some((u) => u.email === 'operator1@example.com'));

    // Sahayak AI API: unauth 401 JSON, authed without GEMINI_API_KEY 503 JSON
    const aiUnauth = await fetch(`${baseUrl}/api/assistant/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'hello' }),
    });
    assert.equal(aiUnauth.status, 401);
    const aiUnauthJson = (await aiUnauth.json()) as { success: boolean; code: string };
    assert.equal(aiUnauthJson.success, false);
    assert.equal(aiUnauthJson.code, 'AUTH_REQUIRED');

    const aiNoKey = await fetch(`${baseUrl}/api/assistant/ask`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ question: 'summary', organisationId: 'ORG-RESP-01' }),
    });
    assert.equal(aiNoKey.status, 503);
    const aiNoKeyJson = (await aiNoKey.json()) as { success: boolean; code: string };
    assert.equal(aiNoKeyJson.success, false);
    assert.equal(aiNoKeyJson.code, 'AI_NOT_CONFIGURED');

    // Logout & verify token revoked, then fresh login succeeds
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' },
    });
    assert.equal(logoutRes.status, 200);

    const revokedRes = await fetch(`${baseUrl}/api/erp/users?orgId=ORG-RESP-01`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(revokedRes.status, 401);

    const freshLogin = await fetch(`${baseUrl}/api/root-auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        identifier: 'roote2e@example.com',
        password: 'StrongRoot!2026#Verify',
      }),
    });
    assert.equal(freshLogin.status, 200);
    passed++;

    // Supabase Transaction Pooler URL-encoded password & explicit config verification
    const poolerUrl =
      'postgresql://postgres.projref123:p%40ss%23word%3A1@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true';
    const poolerDiag = validateDatabaseUrl(poolerUrl, 'DATABASE_URL');
    assert.equal(poolerDiag.valid, true);
    assert.equal(poolerDiag.hostname, 'aws-1-eu-west-1.pooler.supabase.com');
    assert.equal(poolerDiag.port, 6543);
    assert.equal(poolerDiag.database, 'postgres');
    assert.equal(poolerDiag.isPooler, true);
    const clientCfg = buildExplicitClientConfig(poolerUrl, 'DATABASE_URL', {
      connectionTimeoutMillis: 10_000,
      query_timeout: 15_000,
      application_name: 'dharmendra-erp-test',
    });
    assert.equal(clientCfg.host, 'aws-1-eu-west-1.pooler.supabase.com');
    assert.equal(clientCfg.port, 6543);
    assert.equal(clientCfg.database, 'postgres');
    assert.equal(clientCfg.user, 'postgres.projref123');
    assert.equal(clientCfg.password, 'p@ss#word:1');
    assert.ok(!('connectionString' in clientCfg), 'Must not pass raw pgbouncer=true connectionString to Supavisor');
    assert.equal(typeof clientCfg.ssl, 'object');

    // Accurate sanitized DB_CONFIG_INVALID diagnostics (must not falsely blame placeholder hostname)
    const missingPwdDiag = validateDatabaseUrl(
      'postgresql://postgres.projref123@aws-1-eu-west-1.pooler.supabase.com:6543/postgres',
      'DATABASE_URL'
    );
    const missingPwdMsg = formatSanitizedDbConfigIssues(missingPwdDiag.issues);
    assert.match(missingPwdMsg, /missing a database password/i);
    assert.ok(!/placeholder hostname/i.test(missingPwdMsg));
    assert.ok(!missingPwdMsg.includes('projref123'));

    const badPortDiag = validateDatabaseUrl(
      'postgresql://postgres.projref123:SafePass123@aws-1-eu-west-1.pooler.supabase.com:0/postgres',
      'DATABASE_URL'
    );
    const badPortMsg = formatSanitizedDbConfigIssues(badPortDiag.issues);
    assert.match(badPortMsg, /invalid port/i);
    assert.ok(!/placeholder hostname/i.test(badPortMsg));
    assert.ok(!badPortMsg.includes('SafePass123'));

    const overflowPortDiag = validateDatabaseUrl(
      'postgresql://postgres.projref123:SafePass123@aws-1-eu-west-1.pooler.supabase.com:99999/postgres',
      'DATABASE_URL'
    );
    const overflowPortMsg = formatSanitizedDbConfigIssues(overflowPortDiag.issues);
    assert.match(overflowPortMsg, /not a valid URL/i);
    assert.ok(!/placeholder hostname/i.test(overflowPortMsg));
    assert.ok(!overflowPortMsg.includes('SafePass123'));

    const prefixDiag = validateDatabaseUrl(
      'DATABASE_URL=postgresql://postgres.projref123:SafePass123@aws-1-eu-west-1.pooler.supabase.com:6543/postgres',
      'DATABASE_URL'
    );
    const prefixMsg = formatSanitizedDbConfigIssues(prefixDiag.issues);
    assert.match(prefixMsg, /environment key prefix/i);
    assert.ok(!/placeholder hostname/i.test(prefixMsg));
    assert.ok(!prefixMsg.includes('SafePass123'));

    // Non-placeholder FATAL DB CONFIG ERROR routed through classifyServerError
    const classifiedMissingPwd = classifyServerError(
      new Error('[FATAL DB CONFIG ERROR] DATABASE_URL is invalid (host=aws-1-eu-west-1.pooler.supabase.com): DATABASE_URL is missing a database password.')
    );
    assert.equal(classifiedMissingPwd.code, 'DB_CONFIG_INVALID');
    assert.equal(classifiedMissingPwd.status, 503);
    assert.match(classifiedMissingPwd.message, /missing a database password/i);

    // Foundation report must never emit legacy CONFIGURED_AWAITING_POOL status
    const testDb = await initializeErpStore();
    const foundationReport = buildFoundationsStatusReport(testDb, 'ORG-RESP-01');
    const serializedReport = JSON.stringify(foundationReport);
    assert.ok(!serializedReport.includes('CONFIGURED_AWAITING_POOL'), 'CONFIGURED_AWAITING_POOL must be removed');
    const dbReq = foundationReport.pendingExternalRequirements.find((r) => r.key === 'DATABASE_URL');
    assert.ok(dbReq);
    assert.match(dbReq.label, /018/);

    // Health & schema check shapes expose verification steps and migration tracking fields
    const unconfiguredHealth = await checkPostgresHealth();
    assert.equal(unconfiguredHealth.checks.connectionSucceeded, false);
    assert.equal(unconfiguredHealth.checks.select1Succeeded, false);
    assert.equal(unconfiguredHealth.checks.identityVerified, false);

    const unconfiguredSchema = await getPostgresSchemaCheck();
    assert.equal(unconfiguredSchema.checked, false);
    assert.equal(unconfiguredSchema.documentBlobsTable, false);
    assert.equal(unconfiguredSchema.migrationsTable, false);
    assert.equal(unconfiguredSchema.allRequiredMigrationsApplied, false);
    assert.ok(unconfiguredSchema.missingMigrations.includes('018_persistent_document_blobs.sql'));
    passed++;

    console.log(`PASS: ${passed}/${passed} invalidResponseFix assertions passed.`);
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    Object.keys(process.env).forEach((k) => {
      if (!(k in origEnv)) delete process.env[k];
    });
    Object.assign(process.env, origEnv);
    clearEnvCache();
    resetStoreCacheForTests();
  }

  const liveStoreHashAfter = readFileHashIfExists(liveStorePath);
  assert.equal(liveStoreHashAfter, liveStoreHashBefore, 'Live server/data/erp-store.json must remain untouched');
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
