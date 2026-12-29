import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { redactSecrets } from './secretRedactor.ts';

export type AppEnvironment = 'development' | 'staging' | 'production' | 'test';

export interface DatabaseUrlDiagnostics {
  configured: boolean;
  valid: boolean;
  protocol: string | null;
  hostname: string | null;
  port: number | null;
  database: string | null;
  hasUsername: boolean;
  hasPassword: boolean;
  isPooler: boolean;
  sslModeParam: string | null;
  issues: string[];
}

export interface ValidatedEnvConfig {
  appEnv: AppEnvironment;
  isProduction: boolean;
  isVercelRuntime: boolean;
  isVercelProduction: boolean;
  localDevStoreAllowed: boolean;
  strictProductionSecrets: boolean;
  port: number;
  frontendUrl: string;
  superDevEmail: string;
  superDevMobile: string;
  sessionSecret: string;
  sessionKeyVersion: string;
  previousSessionSecrets: string[];
  databaseUrl: string;
  databaseUrlInvalid: boolean;
  databaseUrlDiagnostics: DatabaseUrlDiagnostics;
  directDatabaseUrl: string;
  directDatabaseUrlDiagnostics: DatabaseUrlDiagnostics;
  supabaseUrl: string;
  redisUrl: string;
  backupEncryptionKey: string;
  signingKeyReference: string;
  signingSecret: string;
  sentryDsn: string;
  trustProxyHops: number;
  secretsMode: 'CONFIGURED' | 'EPHEMERAL_FALLBACK';
}

export type SecretConfigStatus = 'VALID' | 'MISSING' | 'INVALID';
export type DatabaseConfigStatus = 'CONFIGURED' | 'MISSING' | 'INVALID' | 'CONNECTION FAILED';

export interface PublicConfigDiagnostics {
  database: DatabaseConfigStatus;
  sessionSecret: SecretConfigStatus;
  backupEncryptionKey: SecretConfigStatus;
  mfaService: 'READY' | 'NOT READY';
  productionConfiguration: 'READY' | 'NOT READY';
  missingCount: number;
  invalidCount: number;
  runtime: {
    appEnv: AppEnvironment;
    isProduction: boolean;
    isVercelRuntime: boolean;
    isVercelProduction: boolean;
    strictProductionSecrets: boolean;
    localDevStoreAllowed: boolean;
  };
}

export interface SafeConfigDiagnostics {
  database: DatabaseConfigStatus;
  databaseIssues: string[];
  sessionSecret: SecretConfigStatus;
  sessionSecretIssues: string[];
  backupEncryptionKey: SecretConfigStatus;
  backupEncryptionKeyIssues: string[];
  mfaService: 'READY' | 'NOT READY';
  productionConfiguration: 'READY' | 'NOT READY';
  missingVariables: string[];
  invalidVariables: string[];
  runtime: {
    appEnv: AppEnvironment;
    isProduction: boolean;
    isVercelRuntime: boolean;
    isVercelProduction: boolean;
    strictProductionSecrets: boolean;
    localDevStoreAllowed: boolean;
  };
}

const INVALID_PLACEHOLDER_HOSTS = new Set([
  'base',
  'host',
  'hostname',
  'server',
  'db',
  'database',
  'postgres',
  'postgresql',
  'supabase',
  'your-host',
  'your-db-host',
  'your_host',
  'example',
  'example.com',
  'placeholder',
  'todo',
  'changeme',
  'change_me',
  'replace_me',
  'null',
  'undefined',
  'none',
  'n/a',
  'string',
  'url',
]);

const PLACEHOLDER_DB_NAMES = new Set(['dbname', 'your-db', 'your_db', 'database_name', 'placeholder']);

function stripWrappingQuotes(value: string): string {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
  ) {
    return value.slice(1, -1).trim();
  }
  return value;
}

function cleanEnvValue(raw: string | undefined): string {
  const v = stripWrappingQuotes((raw ?? '').trim());
  if (!v) return '';
  if (v.startsWith('<') && v.endsWith('>')) return '';
  return v;
}

function isPlaceholderCredential(value: string): boolean {
  const decoded = (() => {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  })().toLowerCase();
  return (
    !decoded ||
    decoded === 'your-password' ||
    decoded === 'your_password' ||
    decoded === '[your-password]' ||
    decoded === '<password>' ||
    decoded === 'change_me' ||
    decoded === 'replace_me' ||
    (decoded.startsWith('[') && decoded.endsWith(']')) ||
    (decoded.startsWith('<') && decoded.endsWith('>'))
  );
}

function isValidDnsOrIpHost(hostname: string): boolean {
  if (!hostname) return false;
  // IPv6 literal wrapped in brackets
  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    const inner = hostname.slice(1, -1);
    return /^[0-9a-f:]+$/i.test(inner) && inner.includes(':');
  }
  // IPv4 literal
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) {
    return hostname.split('.').every((oct) => {
      const n = Number(oct);
      return Number.isInteger(n) && n >= 0 && n <= 255;
    });
  }
  if (hostname === 'localhost') return true;
  if (!hostname.includes('.')) return false;
  if (hostname.length > 253) return false;
  return hostname.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

/**
 * Safely parses and validates a PostgreSQL connection string using Node.js URL.
 * NEVER returns or logs the raw URL, username, or password.
 */
export function validateDatabaseUrl(rawInput: string | undefined, varName = 'DATABASE_URL'): DatabaseUrlDiagnostics {
  const raw = stripWrappingQuotes((rawInput ?? '').trim());
  const empty: DatabaseUrlDiagnostics = {
    configured: false,
    valid: false,
    protocol: null,
    hostname: null,
    port: null,
    database: null,
    hasUsername: false,
    hasPassword: false,
    isPooler: false,
    sslModeParam: null,
    issues: [],
  };

  if (!raw || (raw.startsWith('<') && raw.endsWith('>'))) {
    return { ...empty, issues: [`${varName} is not configured.`] };
  }

  const issues: string[] = [];
  if (/^(?:DATABASE_URL|DIRECT_DATABASE_URL|POSTGRES_URL)\s*=/i.test(raw)) {
    issues.push(`${varName} value starts with an environment key prefix. Paste only the postgres:// or postgresql:// URI.`);
    return { ...empty, configured: true, issues };
  }

  if (/[\r\n\t ]/.test(raw)) {
    issues.push(`${varName} contains whitespace or newline characters.`);
    return { ...empty, configured: true, issues };
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    issues.push(
      `${varName} is not a valid URL. If the password contains special characters (@, :, #, /, ?), URL-encode them.`
    );
    return { ...empty, configured: true, issues };
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'postgres:' && protocol !== 'postgresql:') {
    issues.push(`${varName} protocol must be postgres: or postgresql: (received ${protocol || 'empty'}).`);
  }

  const hostname = parsed.hostname.trim().toLowerCase();
  if (!hostname) {
    issues.push(`${varName} hostname is missing.`);
  } else if (INVALID_PLACEHOLDER_HOSTS.has(hostname)) {
    issues.push(
      `${varName} hostname "${hostname}" is an invalid placeholder host. Set a real Supabase PostgreSQL pooler or database hostname.`
    );
  } else if (/[\[\]<>]/.test(hostname) && !(hostname.startsWith('[') && hostname.endsWith(']'))) {
    issues.push(`${varName} hostname contains invalid placeholder brackets.`);
  } else if (!isValidDnsOrIpHost(hostname)) {
    issues.push(`${varName} hostname "${hostname}" is not a valid PostgreSQL DNS hostname or IP address.`);
  } else if (process.env.VERCEL === '1' && (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]')) {
    issues.push(`${varName} points to loopback host "${hostname}", which is unreachable from Vercel serverless functions.`);
  }

  let port: number | null = null;
  if (parsed.port) {
    if (!/^\d+$/.test(parsed.port)) {
      issues.push(`${varName} port must be numeric.`);
    } else {
      const p = Number(parsed.port);
      if (!Number.isInteger(p) || p < 1 || p > 65535) {
        issues.push(`${varName} port ${p} is out of valid range (1-65535).`);
      } else {
        port = p;
      }
    }
  } else {
    port = 5432;
  }

  let database: string | null = null;
  const rawDbPath = parsed.pathname.replace(/^\/+/, '');
  if (!rawDbPath) {
    issues.push(`${varName} database name is missing (expected path like /postgres).`);
  } else {
    try {
      const decodedDb = decodeURIComponent(rawDbPath).trim();
      if (!decodedDb || !/^[A-Za-z0-9_.\-]+$/.test(decodedDb)) {
        issues.push(`${varName} database name is invalid.`);
      } else if (PLACEHOLDER_DB_NAMES.has(decodedDb.toLowerCase())) {
        issues.push(`${varName} database name "${decodedDb}" is a placeholder.`);
      } else {
        database = decodedDb;
      }
    } catch {
      issues.push(`${varName} database name could not be URL-decoded.`);
    }
  }

  const hasUsername = Boolean(parsed.username);
  const hasPassword = Boolean(parsed.password);
  if (!hasUsername) {
    issues.push(`${varName} is missing a database username.`);
  } else if (isPlaceholderCredential(parsed.username)) {
    issues.push(`${varName} contains a placeholder username.`);
  }
  if (!hasPassword) {
    issues.push(`${varName} is missing a database password.`);
  } else if (isPlaceholderCredential(parsed.password)) {
    issues.push(`${varName} contains a placeholder password (replace [YOUR-PASSWORD] with your real database password).`);
  }

  const sslModeParam = parsed.searchParams.get('sslmode')?.trim().toLowerCase() || null;
  const isPooler =
    Boolean(hostname && hostname.endsWith('.pooler.supabase.com')) ||
    parsed.searchParams.get('pgbouncer')?.toLowerCase() === 'true' ||
    port === 6543;

  return {
    configured: true,
    valid: issues.length === 0,
    protocol: protocol || null,
    hostname: hostname || null,
    port,
    database,
    hasUsername,
    hasPassword,
    isPooler,
    sslModeParam,
    issues,
  };
}

function isWeakPlaceholder(value: string): boolean {
  const lower = value.toLowerCase();
  return (
    !value ||
    lower.includes('change_me') ||
    lower.includes('replace_me') ||
    lower.includes('my_gemini_api_key') ||
    lower.includes('example')
  );
}

let cachedConfig: ValidatedEnvConfig | null = null;
let startupLogged = false;
// Persisted dev/preview-only fallback keys (gitignored via server/data/*.json, mode 0600)
// Ensures encrypted MFA secrets, backup recovery code hashes, and sessions survive server restarts.
// NEVER used when STRICT_PRODUCTION_SECRETS=true.
interface LocalPersistedSecrets {
  sessionSecret: string;
  signingSecret: string;
  backupKey: string;
}

let cachedLocalFallback: LocalPersistedSecrets | null = null;
let cachedLocalFallbackDir: string | null = null;

export function resolveWritableDataDir(): string {
  if (process.env.ERP_DATA_DIR) {
    return path.resolve(process.env.ERP_DATA_DIR);
  }
  // Vercel Functions mount /var/task read-only; only /tmp is writable at runtime.
  if (process.env.VERCEL === '1') {
    return path.resolve('/tmp', 'dharmendra-erp-data');
  }
  return path.resolve(process.cwd(), 'server', 'data');
}

function getOrCreateLocalFallbackSecrets(): LocalPersistedSecrets {
  const dataDir = resolveWritableDataDir();

  if (cachedLocalFallback && cachedLocalFallbackDir === dataDir) {
    return cachedLocalFallback;
  }

  const filePath = path.join(dataDir, '.local-secrets.json');
  if (fs.existsSync(filePath)) {
    let parsed: Partial<LocalPersistedSecrets>;
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<LocalPersistedSecrets>;
    } catch {
      throw new Error(
        `[FATAL KEY STORE ERROR] Existing local secrets file (${filePath}) is unreadable or corrupted. Refusing to silently overwrite it to preserve encrypted MFA data. Restore from backup or set SESSION_SECRET explicitly.`
      );
    }
    if (
      typeof parsed.sessionSecret === 'string' &&
      parsed.sessionSecret.length >= 32 &&
      typeof parsed.signingSecret === 'string' &&
      parsed.signingSecret.length >= 32 &&
      typeof parsed.backupKey === 'string' &&
      parsed.backupKey.length >= 32
    ) {
      cachedLocalFallback = {
        sessionSecret: parsed.sessionSecret,
        signingSecret: parsed.signingSecret,
        backupKey: parsed.backupKey,
      };
      cachedLocalFallbackDir = dataDir;
      return cachedLocalFallback;
    }
    throw new Error(
      `[FATAL KEY STORE ERROR] Existing local secrets file (${filePath}) is missing required keys. Refusing to silently overwrite it to preserve encrypted MFA data. Restore from backup or set SESSION_SECRET explicitly.`
    );
  }

  const fresh: LocalPersistedSecrets = {
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    signingSecret: crypto.randomBytes(32).toString('hex'),
    backupKey: crypto.randomBytes(32).toString('hex'),
  };
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    // Exclusive create ('wx') ensures we never silently overwrite an existing key file
    fs.writeFileSync(filePath, JSON.stringify(fresh, null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EEXIST') {
      return getOrCreateLocalFallbackSecrets();
    }
    // Keep in-memory only if filesystem is genuinely read-only (no existing file overwritten)
  }
  cachedLocalFallback = fresh;
  cachedLocalFallbackDir = dataDir;
  return fresh;
}

export function clearEnvCache(): void {
  cachedConfig = null;
}

export function resolveAppEnv(): AppEnvironment {
  const raw = (cleanEnvValue(process.env.APP_ENV) || cleanEnvValue(process.env.NODE_ENV) || 'development').toLowerCase();
  if (raw === 'production' || raw === 'prod') return 'production';
  if (raw === 'staging') return 'staging';
  if (raw === 'test') return 'test';
  return 'development';
}

export function loadAndValidateEnv(): ValidatedEnvConfig {
  if (cachedConfig) return cachedConfig;

  const appEnv = resolveAppEnv();
  const vercelEnv = cleanEnvValue(process.env.VERCEL_ENV).toLowerCase();
  const isVercelRuntime = process.env.VERCEL === '1' || Boolean(vercelEnv);
  const isVercelProduction = vercelEnv === 'production' || (process.env.VERCEL === '1' && appEnv === 'production');
  const isProduction = appEnv === 'production' || vercelEnv === 'production';
  // LOCAL_DEV_STORE is strictly restricted to explicit local development/test outside Vercel & production.
  const localDevStoreAllowed = !isProduction && !isVercelRuntime;

  const rawSessionSecret = cleanEnvValue(process.env.SESSION_SECRET);
  const rawSuperDevEmail = cleanEnvValue(process.env.SUPER_DEV_EMAIL).toLowerCase();
  const rawSuperDevMobile = cleanEnvValue(process.env.SUPER_DEV_MOBILE);
  const rawDatabaseUrl = cleanEnvValue(process.env.DATABASE_URL);
  const rawDirectDatabaseUrl = cleanEnvValue(process.env.DIRECT_DATABASE_URL);
  const rawBackupKey = cleanEnvValue(process.env.BACKUP_ENCRYPTION_KEY);
  const rawSigningRef = cleanEnvValue(process.env.SIGNING_KEY_REFERENCE);
  const rawSigningSecret = cleanEnvValue(process.env.SIGNING_PRIVATE_KEY) || rawSigningRef;
  const rawPrevSecrets = cleanEnvValue(process.env.SESSION_PREVIOUS_SECRETS);

  const databaseUrlDiagnostics = validateDatabaseUrl(rawDatabaseUrl, 'DATABASE_URL');
  const directDatabaseUrlDiagnostics = validateDatabaseUrl(rawDirectDatabaseUrl, 'DIRECT_DATABASE_URL');
  const databaseUrlInvalid = databaseUrlDiagnostics.configured && !databaseUrlDiagnostics.valid;

  const enforceStrictSecrets =
    cleanEnvValue(process.env.STRICT_PRODUCTION_SECRETS).toLowerCase() === 'true';
  // Vercel Production must NEVER fall back to ephemeral/tmp local secrets.
  const requireConfiguredSecrets = enforceStrictSecrets || (isVercelProduction && appEnv !== 'test');

  const hasValidSessionSecret =
    Boolean(rawSessionSecret) && !isWeakPlaceholder(rawSessionSecret) && rawSessionSecret.length >= 32;
  const hasValidBackupKey =
    Boolean(rawBackupKey) && !isWeakPlaceholder(rawBackupKey) && rawBackupKey.length >= 32;
  const hasValidDatabaseUrl = databaseUrlDiagnostics.valid;

  const errors: string[] = [];
  const warnings: string[] = [];

  const missingOrWeakReason = (varName: string, rawVal: string): string => {
    if (!rawVal) return `${varName} is missing (must be at least 32 characters).`;
    if (isWeakPlaceholder(rawVal)) return `${varName} uses a weak placeholder value (must be cryptographically random).`;
    if (rawVal.length < 32) return `${varName} is too short (must be at least 32 characters).`;
    return `${varName} is invalid.`;
  };

  if (!hasValidSessionSecret) {
    const msg = missingOrWeakReason('SESSION_SECRET', rawSessionSecret);
    if (requireConfiguredSecrets) errors.push(msg);
    else if (isProduction || appEnv === 'staging') warnings.push(msg);
  }
  if (!hasValidBackupKey) {
    const msg = missingOrWeakReason('BACKUP_ENCRYPTION_KEY', rawBackupKey);
    if (requireConfiguredSecrets) errors.push(msg);
    else if (isProduction || appEnv === 'staging') warnings.push(msg);
  }
  if (!hasValidDatabaseUrl) {
    const detail = databaseUrlDiagnostics.issues.join(' ');
    const msg = databaseUrlInvalid
      ? `DATABASE_URL is invalid (host=${databaseUrlDiagnostics.hostname || 'unparsed'}): ${detail}`
      : 'DATABASE_URL is missing (must be a valid postgres:// or postgresql:// connection string).';
    if (enforceStrictSecrets) errors.push(msg);
    else if (databaseUrlInvalid || isProduction || appEnv === 'staging') warnings.push(msg);
  }

  let normalizedSuperDevEmail = rawSuperDevEmail;
  if (normalizedSuperDevEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedSuperDevEmail)) {
    warnings.push('SUPER_DEV_EMAIL is malformed and was ignored.');
    normalizedSuperDevEmail = '';
  }

  let normalizedSuperDevMobile = rawSuperDevMobile.replace(/[\s\-()]/g, '');
  if (normalizedSuperDevMobile && !/^\+[1-9]\d{6,14}$/.test(normalizedSuperDevMobile)) {
    if (/^[6-9]\d{9}$/.test(normalizedSuperDevMobile)) {
      normalizedSuperDevMobile = `+91${normalizedSuperDevMobile}`;
      warnings.push('SUPER_DEV_MOBILE normalized to E.164 (+91 prefix).');
    } else if (/^[1-9]\d{9,14}$/.test(normalizedSuperDevMobile)) {
      normalizedSuperDevMobile = `+${normalizedSuperDevMobile}`;
      warnings.push('SUPER_DEV_MOBILE normalized to E.164 (+ prefix).');
    } else {
      warnings.push('SUPER_DEV_MOBILE is not valid E.164 format and was ignored.');
      normalizedSuperDevMobile = '';
    }
  }

  if (errors.length > 0) {
    throw new Error(`[FATAL STARTUP CONFIG ERROR] ${redactSecrets(errors.join(' | '), { maxLength: 600 })}`);
  }

  if (warnings.length > 0 && !startupLogged) {
    console.warn(`[Dharmendra ERP Startup Warning] ${redactSecrets(warnings.join(' | '), { maxLength: 600 })}`);
  }

  const needsFallback = !hasValidSessionSecret || !rawSigningSecret || !hasValidBackupKey;
  const fallback = needsFallback ? getOrCreateLocalFallbackSecrets() : null;
  const sessionSecret = hasValidSessionSecret ? rawSessionSecret : fallback!.sessionSecret;
  const signingSecret = rawSigningSecret || fallback!.signingSecret;
  const backupEncryptionKey = hasValidBackupKey ? rawBackupKey : fallback!.backupKey;
  const secretsMode = hasValidSessionSecret && hasValidBackupKey ? 'CONFIGURED' : 'EPHEMERAL_FALLBACK';
  const sessionKeyVersion = cleanEnvValue(process.env.SESSION_KEY_VERSION) || 'v1';
  const previousSessionSecrets = rawPrevSecrets
    ? rawPrevSecrets
        .split(',')
        .map((entry) => {
          const trimmed = entry.trim();
          const colonIdx = trimmed.indexOf(':');
          // Allow optional version label prefix like "v1:<secret>" while preserving raw secrets
          if (colonIdx > 0 && colonIdx <= 16 && /^[a-zA-Z0-9._-]+$/.test(trimmed.slice(0, colonIdx))) {
            return trimmed.slice(colonIdx + 1).trim();
          }
          return trimmed;
        })
        .filter((s) => s.length >= 16)
    : [];

  const portParsed = Number(cleanEnvValue(process.env.PORT) || '3000');
  const port = Number.isInteger(portParsed) && portParsed > 0 && portParsed <= 65535 ? portParsed : 3000;
  const trustProxyParsed = Number(cleanEnvValue(process.env.TRUST_PROXY_HOPS) || (isProduction ? '1' : '0'));
  const trustProxyHops = Number.isInteger(trustProxyParsed) && trustProxyParsed >= 0 && trustProxyParsed <= 5
    ? trustProxyParsed
    : 0;

  cachedConfig = {
    appEnv,
    isProduction,
    isVercelRuntime,
    isVercelProduction,
    localDevStoreAllowed,
    strictProductionSecrets: enforceStrictSecrets,
    port,
    frontendUrl: cleanEnvValue(process.env.FRONTEND_URL) || cleanEnvValue(process.env.APP_URL),
    // Never hardcode privileged production identities in source code
    superDevEmail: normalizedSuperDevEmail,
    superDevMobile: normalizedSuperDevMobile,
    sessionSecret,
    sessionKeyVersion,
    previousSessionSecrets,
    // Keep only validated DATABASE_URL; invalid values are flagged via databaseUrlInvalid for fail-closed handling
    databaseUrl: databaseUrlDiagnostics.valid ? rawDatabaseUrl : '',
    databaseUrlInvalid,
    databaseUrlDiagnostics,
    directDatabaseUrl: directDatabaseUrlDiagnostics.valid ? rawDirectDatabaseUrl : '',
    directDatabaseUrlDiagnostics,
    supabaseUrl: cleanEnvValue(process.env.SUPABASE_URL),
    redisUrl: cleanEnvValue(process.env.REDIS_URL),
    backupEncryptionKey,
    signingKeyReference: rawSigningRef || (enforceStrictSecrets ? '' : 'ephemeral-hmac-key'),
    signingSecret,
    sentryDsn: cleanEnvValue(process.env.SENTRY_DSN),
    trustProxyHops,
    secretsMode,
  };

  if (!startupLogged) {
    startupLogged = true;
    const dbLog = databaseUrlDiagnostics.valid
      ? `POSTGRES_CONFIGURED(host=${databaseUrlDiagnostics.hostname},port=${databaseUrlDiagnostics.port},pooler=${databaseUrlDiagnostics.isPooler})`
      : databaseUrlInvalid
        ? `POSTGRES_INVALID(host=${databaseUrlDiagnostics.hostname || 'unparsed'})`
        : localDevStoreAllowed
          ? 'LOCAL_DEV_STORE'
          : 'DATABASE_NOT_CONFIGURED';
    console.info(
      `[Dharmendra ERP Startup] Env=${appEnv} | Vercel=${isVercelRuntime}(${vercelEnv || 'none'}) | Strict=${enforceStrictSecrets} | Secrets=${secretsMode} | SessionKey=${sessionKeyVersion} | Db=${dbLog} | RateLimit=${cachedConfig.redisUrl ? 'REDIS_CONFIGURED' : 'MEMORY_DEV_FALLBACK'} | DailyRootPwd=REMOVED`
    );
    if (process.env.VERCEL === '1' && !hasValidSessionSecret) {
      console.error(
        '[Dharmendra ERP CRITICAL CONFIG] VERCEL=1 detected without a persistent SESSION_SECRET (>=32 chars). Each serverless instance generates a different random key in /tmp, causing valid sessions to fail signature checks across invocations. Set SESSION_SECRET in Vercel Project Settings -> Environment Variables and redeploy.'
      );
    }
  }

  return cachedConfig;
}

/**
 * Pure, non-throwing, secret-free server configuration diagnostics.
 * Safe to invoke even when loadAndValidateEnv() throws on incomplete production configuration.
 * NEVER returns secret values, passwords, database URLs, or key material.
 */
export function getSafeConfigDiagnostics(options?: {
  dbConnected?: boolean | null;
  dbCheckAttempted?: boolean;
  mfaKeyDecryptable?: boolean | null;
}): SafeConfigDiagnostics {
  const appEnv = resolveAppEnv();
  const vercelEnv = cleanEnvValue(process.env.VERCEL_ENV).toLowerCase();
  const isVercelRuntime = process.env.VERCEL === '1' || Boolean(vercelEnv);
  const isVercelProduction = vercelEnv === 'production' || (process.env.VERCEL === '1' && appEnv === 'production');
  const isProduction = appEnv === 'production' || vercelEnv === 'production';
  const strictProductionSecrets = cleanEnvValue(process.env.STRICT_PRODUCTION_SECRETS).toLowerCase() === 'true';
  const localDevStoreAllowed = !isProduction && !isVercelRuntime;

  const rawDatabaseUrl = cleanEnvValue(process.env.DATABASE_URL);
  const rawSessionSecret = cleanEnvValue(process.env.SESSION_SECRET);
  const rawBackupKey = cleanEnvValue(process.env.BACKUP_ENCRYPTION_KEY);

  const dbDiag = validateDatabaseUrl(rawDatabaseUrl, 'DATABASE_URL');
  const databaseIssues = [...dbDiag.issues];
  let database: DatabaseConfigStatus;
  if (!dbDiag.configured) {
    database = 'MISSING';
    if (cleanEnvValue(process.env.POSTGRES_URL) || cleanEnvValue(process.env.SUPABASE_DB_URL)) {
      databaseIssues.push(
        'Alternate database variable detected (POSTGRES_URL/SUPABASE_DB_URL), but DATABASE_URL is authoritative and must be set explicitly.'
      );
    }
  } else if (!dbDiag.valid) {
    database = 'INVALID';
  } else if (options?.dbCheckAttempted && options.dbConnected === false) {
    database = 'CONNECTION FAILED';
    databaseIssues.push('PostgreSQL connectivity check (SELECT 1) failed.');
  } else {
    database = 'CONFIGURED';
  }

  const evalSecret = (name: string, rawVal: string): { status: SecretConfigStatus; issues: string[] } => {
    if (!rawVal) return { status: 'MISSING', issues: [`${name} is not set.`] };
    const issues: string[] = [];
    if (isWeakPlaceholder(rawVal)) {
      issues.push(`${name} contains a placeholder value.`);
    }
    if (rawVal.length < 32) {
      issues.push(`${name} must be at least 32 characters.`);
    }
    return issues.length > 0 ? { status: 'INVALID', issues } : { status: 'VALID', issues: [] };
  };

  const sessionEval = evalSecret('SESSION_SECRET', rawSessionSecret);
  const backupEval = evalSecret('BACKUP_ENCRYPTION_KEY', rawBackupKey);

  const missingVariables: string[] = [];
  const invalidVariables: string[] = [];
  if (database === 'MISSING') missingVariables.push('DATABASE_URL');
  if (database === 'INVALID') invalidVariables.push('DATABASE_URL');
  if (sessionEval.status === 'MISSING') missingVariables.push('SESSION_SECRET');
  if (sessionEval.status === 'INVALID') invalidVariables.push('SESSION_SECRET');
  if (backupEval.status === 'MISSING') missingVariables.push('BACKUP_ENCRYPTION_KEY');
  if (backupEval.status === 'INVALID') invalidVariables.push('BACKUP_ENCRYPTION_KEY');

  const mfaService: 'READY' | 'NOT READY' =
    sessionEval.status === 'VALID' && options?.mfaKeyDecryptable !== false ? 'READY' : 'NOT READY';
  const productionConfiguration: 'READY' | 'NOT READY' =
    database === 'CONFIGURED' &&
    sessionEval.status === 'VALID' &&
    backupEval.status === 'VALID' &&
    mfaService === 'READY'
      ? 'READY'
      : 'NOT READY';

  return {
    database,
    databaseIssues,
    sessionSecret: sessionEval.status,
    sessionSecretIssues: sessionEval.issues,
    backupEncryptionKey: backupEval.status,
    backupEncryptionKeyIssues: backupEval.issues,
    mfaService,
    productionConfiguration,
    missingVariables,
    invalidVariables,
    runtime: {
      appEnv,
      isProduction,
      isVercelRuntime,
      isVercelProduction,
      strictProductionSecrets,
      localDevStoreAllowed,
    },
  };
}

/**
 * Public-safe, status-only diagnostics suitable for unauthenticated health checks.
 * Exposes configuration readiness enums and counts ONLY — never secret values,
 * environment variable names, hostnames, or detailed issue strings.
 */
export function getPublicConfigDiagnostics(options?: {
  dbConnected?: boolean | null;
  dbCheckAttempted?: boolean;
  mfaKeyDecryptable?: boolean | null;
}): PublicConfigDiagnostics {
  const full = getSafeConfigDiagnostics(options);
  return {
    database: full.database,
    sessionSecret: full.sessionSecret,
    backupEncryptionKey: full.backupEncryptionKey,
    mfaService: full.mfaService,
    productionConfiguration: full.productionConfiguration,
    missingCount: full.missingVariables.length,
    invalidCount: full.invalidVariables.length,
    runtime: full.runtime,
  };
}
