import crypto from 'node:crypto';
import type express from 'express';
import { redactError, redactSecrets } from './secretRedactor.ts';

export interface ClassifiedApiError {
  status: number;
  code: string;
  message: string;
}

export interface ApiErrorObject {
  code: string;
  message: string;
  errorId: string;
}

const STATUS_CODE_MAP = new Map<number, string>([
  [400, 'BAD_REQUEST'],
  [401, 'AUTH_REQUIRED'],
  [403, 'FORBIDDEN'],
  [404, 'NOT_FOUND'],
  [409, 'CONFLICT'],
  [410, 'GONE'],
  [413, 'PAYLOAD_TOO_LARGE'],
  [422, 'UNPROCESSABLE_ENTITY'],
  [423, 'ACCOUNT_LOCKED'],
  [429, 'RATE_LIMITED'],
  [500, 'SERVER_ERROR'],
  [501, 'NOT_IMPLEMENTED'],
  [502, 'UPSTREAM_ERROR'],
  [503, 'SERVICE_UNAVAILABLE'],
  [504, 'GATEWAY_TIMEOUT'],
]);

/**
 * Strips database URLs, passwords, JWTs, API keys, live secret values, and bearer tokens from server log strings.
 */
export function sanitizeErrorForLog(err: unknown): string {
  return redactError(err, 320);
}

export function resolveRequestId(req: express.Request): string {
  const header = String(req.headers['x-request-id'] || req.headers['x-vercel-id'] || '').trim();
  if (header && /^[A-Za-z0-9:._-]{6,100}$/.test(header)) return header;
  return crypto.randomUUID();
}

/**
 * Produces a safe, credential-free DB_CONFIG_INVALID message describing the actual
 * validation failure instead of always assuming a placeholder hostname.
 */
export function formatSanitizedDbConfigMessage(rawMessage: string): string {
  const safe = redactSecrets(rawMessage || '', { maxLength: 240, redactEnvNames: true });
  const lower = safe.toLowerCase();
  if (lower.includes('placeholder host') || /\bhost=base\b/.test(lower) || /enotfound\s+base\b/.test(lower)) {
    return 'DATABASE_URL uses an invalid or placeholder hostname. Update DATABASE_URL in Vercel Environment Variables with your real Supabase PostgreSQL pooler URI and redeploy.';
  }
  if (lower.includes('loopback host')) {
    return 'DATABASE_URL points to a loopback host (localhost/127.0.0.1), which is unreachable from Vercel serverless functions. Use your Supabase PostgreSQL pooler URI and redeploy.';
  }
  if (lower.includes('placeholder password')) {
    return 'DATABASE_URL contains a placeholder password. Replace it with your real URL-encoded database password and redeploy.';
  }
  if (lower.includes('missing a database password')) {
    return 'DATABASE_URL is missing a database password. Update DATABASE_URL with your full Supabase PostgreSQL pooler URI and redeploy.';
  }
  if (lower.includes('placeholder username') || lower.includes('missing a database username')) {
    return 'DATABASE_URL is missing or has a placeholder username. Use postgres.<project-ref> for Supabase Transaction Pooler (port 6543) and redeploy.';
  }
  if (lower.includes('environment key prefix')) {
    return 'DATABASE_URL starts with an environment key prefix (e.g. DATABASE_URL=). Paste only the postgresql:// URI value and redeploy.';
  }
  if (lower.includes('whitespace or newline')) {
    return 'DATABASE_URL contains whitespace or newline characters. Remove extra spaces/newlines and redeploy.';
  }
  if (lower.includes('not a valid url')) {
    return 'DATABASE_URL is not a valid URL. URL-encode special characters (@, :, #, /, ?) in the database password and redeploy.';
  }
  if (lower.includes('port')) {
    return 'DATABASE_URL has an invalid port number (expected 1-65535, e.g. 6543 for Supabase Transaction Pooler). Update DATABASE_URL and redeploy.';
  }
  if (lower.includes('protocol must be')) {
    return 'DATABASE_URL must start with postgres:// or postgresql://. Update DATABASE_URL and redeploy.';
  }
  if (lower.includes('database name')) {
    return 'DATABASE_URL has a missing or invalid database name (expected /postgres for Supabase). Update DATABASE_URL and redeploy.';
  }
  if (lower.includes('not a valid postgresql dns hostname') || lower.includes('placeholder brackets')) {
    return 'DATABASE_URL hostname is malformed or contains brackets. Use your real Supabase PostgreSQL pooler hostname and redeploy.';
  }
  return 'DATABASE_URL configuration is invalid. Verify protocol, username, URL-encoded password, pooler host, port, and database name in Vercel Environment Variables and redeploy.';
}

export function formatSanitizedDbConfigIssues(issues: string[]): string {
  return formatSanitizedDbConfigMessage(issues.join(' '));
}

/**
 * Maps runtime, parser, config, and PostgreSQL errors into predictable HTTP statuses,
 * error codes, and safe user-facing messages with zero secret or stack-trace exposure.
 */
export function classifyServerError(err: unknown): ClassifiedApiError {
  const anyErr = err as {
    type?: string;
    status?: number;
    statusCode?: number;
    code?: string;
    category?: string;
    message?: string;
    diagnostic?: { category?: string; code?: string | null; causeCode?: string | null; hostname?: string | null };
    cause?: { code?: string; message?: string };
  };
  const errType = String(anyErr?.type || '');
  const errCode = String(anyErr?.diagnostic?.code || anyErr?.code || anyErr?.cause?.code || '');
  const pgCategory = String(anyErr?.diagnostic?.category || anyErr?.category || '');
  const msg = String(anyErr?.message || '');

  // Exact PostgreSQL diagnostic classification (preserves original category & error code)
  if (pgCategory === 'CONFIG') {
    return {
      status: 503,
      code: 'DB_CONFIG_INVALID',
      message: formatSanitizedDbConfigMessage(msg),
    };
  }
  if (pgCategory === 'SSL') {
    return {
      status: 503,
      code: 'DB_SSL_ERROR',
      message:
        'PostgreSQL TLS/SSL verification failed. Configure PG_SSL_CA with the Supabase CA certificate or set PG_SSL_MODE=require-no-verify in Vercel Environment Variables.',
    };
  }
  if (pgCategory === 'AUTHENTICATION') {
    const isTenantNotFound = errCode.toUpperCase() === 'XX000' || /tenant or user not found/i.test(msg);
    return {
      status: 503,
      code: isTenantNotFound ? 'DB_TENANT_NOT_FOUND' : 'DB_AUTH_FAILED',
      message: isTenantNotFound
        ? 'Supabase Pooler rejected the tenant/username (XX000). Use username format postgres.<project-ref> matching the pooler region and port 6543.'
        : 'PostgreSQL authentication failed. Verify the URL-encoded password and username in DATABASE_URL.',
    };
  }
  if (pgCategory === 'DNS') {
    const isBase = anyErr?.diagnostic?.hostname === 'base' || /ENOTFOUND\s+base\b/i.test(msg);
    return {
      status: 503,
      code: isBase ? 'DB_CONFIG_INVALID' : 'DB_DNS_ERROR',
      message: isBase
        ? 'PostgreSQL hostname "base" is invalid and cannot be resolved. Replace DATABASE_URL with your real Supabase Transaction Pooler URI.'
        : `DNS lookup failed for the PostgreSQL hostname (${errCode || 'ENOTFOUND'}). Verify the pooler host in DATABASE_URL.`,
    };
  }
  if (pgCategory === 'TIMEOUT') {
    return {
      status: 503,
      code: 'DB_TIMEOUT',
      message: `PostgreSQL connection or query timed out (${errCode || 'TIMEOUT'}). Verify Supabase database status and Transaction Pooler port 6543.`,
    };
  }
  if (pgCategory === 'NETWORK') {
    return {
      status: 503,
      code: 'DB_NETWORK_ERROR',
      message: `Network error connecting to PostgreSQL (${errCode || 'NETWORK'}). Use the IPv4 Supabase Transaction Pooler URI (port 6543) on Vercel.`,
    };
  }
  if (pgCategory === 'SCHEMA') {
    return {
      status: 503,
      code: 'DB_SCHEMA_MISSING',
      message:
        'Required database tables or columns are missing. Apply Supabase migrations 011_vercel_runtime_state.sql and 012_permanent_org_persistence.sql.',
    };
  }
  if (pgCategory === 'DRIVER') {
    return {
      status: 503,
      code: 'DB_DRIVER_ERROR',
      message: `PostgreSQL driver/protocol error (${errCode || 'DRIVER'}). Verify Transaction Pooler compatibility and prepared statement handling.`,
    };
  }

  // Body-parser malformed JSON
  if (errType === 'entity.parse.failed' || (err instanceof SyntaxError && anyErr?.status === 400)) {
    return {
      status: 400,
      code: 'INVALID_JSON',
      message: 'Malformed JSON request body. Please verify the submitted data and retry.',
    };
  }
  // Body-parser payload too large
  if (errType === 'entity.too.large' || anyErr?.status === 413 || anyErr?.statusCode === 413) {
    return {
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request payload exceeds the allowed size limit (4.5 MB max on Vercel serverless).',
    };
  }
  // Body-parser unsupported charset / encoding
  if (errType === 'encoding.unsupported' || errType === 'charset.unsupported') {
    return {
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Unsupported request content encoding.',
    };
  }
  // Fatal env/config error — name only the affected variable(s), never secret values
  if (msg.includes('FATAL STARTUP CONFIG ERROR')) {
    const affected: string[] = [];
    if (/\bDATABASE_URL\b/.test(msg)) affected.push('DATABASE_URL');
    if (/\bSESSION_SECRET\b/.test(msg)) affected.push('SESSION_SECRET');
    if (/\bBACKUP_ENCRYPTION_KEY\b/.test(msg)) affected.push('BACKUP_ENCRYPTION_KEY');
    const targetList =
      affected.length > 0 ? affected.join(', ') : 'DATABASE_URL, SESSION_SECRET, and BACKUP_ENCRYPTION_KEY';
    return {
      status: 503,
      code: 'SERVER_CONFIG_ERROR',
      message: `Server configuration is incomplete or invalid. Verify ${targetList} in Vercel Environment Variables (secrets must be at least 32 random characters; DATABASE_URL must be a valid Supabase PostgreSQL URI) and redeploy.`,
    };
  }
  if (msg.includes('FATAL KEY STORE ERROR')) {
    return {
      status: 503,
      code: 'KEY_STORE_ERROR',
      message:
        'Server encryption key store could not be initialized. Set SESSION_SECRET explicitly in server environment variables.',
    };
  }
  // SSL / TLS chain failure (common with Supabase pooler without custom CA)
  if (
    /SELF_SIGNED_CERT_IN_CHAIN|DEPTH_ZERO_SELF_SIGNED_CERT|UNABLE_TO_GET_ISSUER_CERT|CERT_HAS_EXPIRED/i.test(
      `${errCode} ${msg}`
    )
  ) {
    return {
      status: 503,
      code: 'DB_SSL_ERROR',
      message:
        'PostgreSQL TLS certificate verification failed. Set PG_SSL_CA to your Supabase CA certificate or set PG_SSL_MODE=require-no-verify in Vercel Environment Variables.',
    };
  }
  // PostgreSQL auth/credentials error
  if (errCode === '28P01' || /password authentication failed/i.test(msg)) {
    return {
      status: 503,
      code: 'DB_AUTH_FAILED',
      message: 'PostgreSQL authentication failed. Verify DATABASE_URL credentials in Vercel Environment Variables.',
    };
  }
  // PostgreSQL missing table/column (migration not applied)
  if (errCode === '42P01' || errCode === '42703') {
    return {
      status: 503,
      code: 'DB_SCHEMA_MISSING',
      message:
        'Required database tables or columns are missing. Apply Supabase migrations 011_vercel_runtime_state.sql and 012_permanent_org_persistence.sql.',
    };
  }
  // Invalid or placeholder DATABASE_URL (e.g. ENOTFOUND base, malformed URI, missing credentials)
  if (msg.includes('FATAL DB CONFIG ERROR')) {
    return {
      status: 503,
      code: 'DB_CONFIG_INVALID',
      message: formatSanitizedDbConfigMessage(msg),
    };
  }
  if (/ENOTFOUND\s+base\b/i.test(msg)) {
    return {
      status: 503,
      code: 'DB_CONFIG_INVALID',
      message:
        'PostgreSQL hostname "base" is invalid and cannot be resolved. Replace DATABASE_URL in Vercel Environment Variables with your real Supabase PostgreSQL pooler URI and redeploy.',
    };
  }
  // Missing DATABASE_URL in production / Vercel runtime
  if (/DATABASE_URL is required in production|DATABASE_URL is missing on Vercel/i.test(msg)) {
    return {
      status: 503,
      code: 'DATABASE_NOT_CONFIGURED',
      message:
        'DATABASE_URL is required in production and Vercel environments. LOCAL_DEV_STORE is disabled.',
    };
  }
  // PostgreSQL connectivity / timeout / pooler exhaustion
  if (
    /FATAL DB LOAD ERROR|FATAL PRODUCTION DB ERROR|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|ECONNRESET|Connection terminated|57P01|08006|08001|53300/i.test(
      `${errCode} ${msg}`
    )
  ) {
    return {
      status: 503,
      code: 'DB_UNAVAILABLE',
      message:
        'Unable to connect to Supabase PostgreSQL. Verify DATABASE_URL (Transaction/Session Pooler for IPv4), SSL mode, and database status.',
    };
  }
  // PG unique / FK violations
  if (errCode === '23505') {
    return { status: 409, code: 'CONFLICT', message: 'A record with this unique identifier already exists.' };
  }
  if (errCode === '23503') {
    return { status: 400, code: 'RELATION_INVALID', message: 'Referenced organisation or account record does not exist.' };
  }
  return {
    status: 500,
    code: 'SERVER_ERROR',
    message: 'An unexpected server error occurred. Please retry or contact your administrator.',
  };
}

export function buildErrorEnvelope(code: string, message: string, errorId: string): {
  ok: false;
  success: false;
  error: ApiErrorObject;
  code: string;
  errorId: string;
  message: string;
} {
  const safeMessage = redactSecrets(message, { maxLength: 600 });
  return {
    ok: false,
    success: false,
    error: { code, message: safeMessage, errorId },
    code,
    errorId,
    message: safeMessage,
  };
}

export function sendApiError(
  res: express.Response,
  status: number,
  code: string,
  message: string,
  errorId?: string
): void {
  if (res.headersSent) return;
  const resolvedId = errorId || crypto.randomUUID();
  res.status(status).json(buildErrorEnvelope(code, message, resolvedId));
}

export function sendClassifiedApiError(
  req: express.Request,
  res: express.Response,
  err: unknown,
  scope: string
): void {
  const anyErr = err as {
    errorId?: string;
    diagnostic?: { errorId?: string; category?: string; code?: string | null; causeCode?: string | null; hostname?: string | null; port?: number | null };
  };
  const errorId = anyErr?.diagnostic?.errorId || anyErr?.errorId || resolveRequestId(req);
  const classified = classifyServerError(err);
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      scope: 'erp_api_error',
      area: scope,
      errorId,
      method: req.method,
      path: req.originalUrl?.split('?')[0] || req.path || '',
      status: classified.status,
      code: classified.code,
      ...(anyErr?.diagnostic
        ? {
            pgCategory: anyErr.diagnostic.category,
            pgCode: anyErr.diagnostic.code,
            pgCauseCode: anyErr.diagnostic.causeCode,
            pgHost: anyErr.diagnostic.hostname,
            pgPort: anyErr.diagnostic.port,
          }
        : {}),
      detail: sanitizeErrorForLog(err),
    })
  );
  sendApiError(res, classified.status, classified.code, classified.message, errorId);
}

/**
 * Express 4 wrapper ensuring rejected promises from async handlers always reach JSON error handling
 * instead of hanging until a serverless 504 HTML timeout.
 */
export function asyncHandler<Req extends express.Request = express.Request>(
  fn: (req: Req, res: express.Response, next: express.NextFunction) => Promise<unknown>
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as Req, res, next)).catch(next);
  };
}

/**
 * Normalizes every JSON response emitted under /api to the consistent contract:
 *   Success: { success: true, ok: true, data: ..., message: ... , ...existingFields }
 *   Failure: { success: false, ok: false, error: { code, message, errorId }, code, errorId, message }
 * Preserves existing fields for full backward compatibility across all ERP modules.
 */
export function installJsonResponseNormalizer(app: express.Express): void {
  app.use('/api', (req, res, next) => {
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (body && typeof body === 'object' && !Array.isArray(body)) {
        const record = body as Record<string, unknown>;
        const statusCode = res.statusCode || 200;
        const inferredOk =
          typeof record.ok === 'boolean'
            ? record.ok
            : typeof record.success === 'boolean'
              ? record.success
              : statusCode < 400;

        if (!inferredOk) {
          const existingErr = record.error;
          const isErrObj = Boolean(existingErr && typeof existingErr === 'object' && !Array.isArray(existingErr));
          const errObj = isErrObj ? (existingErr as Record<string, unknown>) : null;
          const code =
            (typeof errObj?.code === 'string' && errObj.code.trim()) ||
            (typeof record.code === 'string' && record.code.trim()) ||
            STATUS_CODE_MAP.get(statusCode) ||
            'SERVER_ERROR';
          const message =
            (typeof errObj?.message === 'string' && errObj.message.trim()) ||
            (typeof existingErr === 'string' && existingErr.trim()) ||
            (typeof record.message === 'string' && record.message.trim()) ||
            'Request failed. Please retry.';
          const errorId =
            (typeof errObj?.errorId === 'string' && errObj.errorId.trim()) ||
            (typeof record.errorId === 'string' && record.errorId.trim()) ||
            (typeof record.requestId === 'string' && record.requestId.trim()) ||
            resolveRequestId(req);

          return origJson({
            ...record,
            ...buildErrorEnvelope(code, message, errorId),
          });
        }

        const normalized: Record<string, unknown> = { ...record };
        normalized.ok = true;
        normalized.success = true;
        if (!('data' in normalized)) {
          normalized.data = {};
        }
        if (typeof normalized.message !== 'string' || !normalized.message.trim()) {
          normalized.message = 'Operation completed';
        }
        return origJson(normalized);
      }
      return origJson(body);
    }) as typeof res.json;
    next();
  });
}
