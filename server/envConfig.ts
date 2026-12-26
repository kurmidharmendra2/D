import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type AppEnvironment = 'development' | 'staging' | 'production' | 'test';

export interface ValidatedEnvConfig {
  appEnv: AppEnvironment;
  isProduction: boolean;
  strictProductionSecrets: boolean;
  port: number;
  frontendUrl: string;
  superDevEmail: string;
  superDevMobile: string;
  sessionSecret: string;
  sessionKeyVersion: string;
  previousSessionSecrets: string[];
  databaseUrl: string;
  directDatabaseUrl: string;
  supabaseUrl: string;
  redisUrl: string;
  backupEncryptionKey: string;
  signingKeyReference: string;
  signingSecret: string;
  sentryDsn: string;
  trustProxyHops: number;
  secretsMode: 'CONFIGURED' | 'EPHEMERAL_FALLBACK';
}

function cleanEnvValue(raw: string | undefined): string {
  const v = (raw ?? '').trim();
  if (!v) return '';
  if (v.startsWith('<') && v.endsWith('>')) return '';
  return v;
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
  const isProduction = appEnv === 'production';

  const rawSessionSecret = cleanEnvValue(process.env.SESSION_SECRET);
  const rawSuperDevEmail = cleanEnvValue(process.env.SUPER_DEV_EMAIL).toLowerCase();
  const rawSuperDevMobile = cleanEnvValue(process.env.SUPER_DEV_MOBILE);
  const rawDatabaseUrl = cleanEnvValue(process.env.DATABASE_URL);
  const rawDirectDatabaseUrl = cleanEnvValue(process.env.DIRECT_DATABASE_URL);
  const rawBackupKey = cleanEnvValue(process.env.BACKUP_ENCRYPTION_KEY);
  const rawSigningRef = cleanEnvValue(process.env.SIGNING_KEY_REFERENCE);
  const rawSigningSecret = cleanEnvValue(process.env.SIGNING_PRIVATE_KEY) || rawSigningRef;
  const rawPrevSecrets = cleanEnvValue(process.env.SESSION_PREVIOUS_SECRETS);

  const enforceStrictSecrets =
    cleanEnvValue(process.env.STRICT_PRODUCTION_SECRETS).toLowerCase() === 'true';

  const hasValidSessionSecret =
    Boolean(rawSessionSecret) && !isWeakPlaceholder(rawSessionSecret) && rawSessionSecret.length >= 32;
  const hasValidBackupKey =
    Boolean(rawBackupKey) && !isWeakPlaceholder(rawBackupKey) && rawBackupKey.length >= 32;
  const hasValidDatabaseUrl =
    Boolean(rawDatabaseUrl) &&
    !isWeakPlaceholder(rawDatabaseUrl) &&
    /^postgres(?:ql)?:\/\//i.test(rawDatabaseUrl);

  const errors: string[] = [];
  const warnings: string[] = [];

  if (!hasValidSessionSecret) {
    const msg = 'SESSION_SECRET must be explicitly configured with at least 32 characters in production.';
    if (enforceStrictSecrets) errors.push(msg);
    else if (isProduction || appEnv === 'staging') warnings.push(msg);
  }
  if (!hasValidBackupKey) {
    const msg = 'BACKUP_ENCRYPTION_KEY must be explicitly configured with at least 32 characters in production.';
    if (enforceStrictSecrets) errors.push(msg);
    else if (isProduction || appEnv === 'staging') warnings.push(msg);
  }
  if (!hasValidDatabaseUrl) {
    const msg = 'DATABASE_URL must be configured with a valid postgres:// or postgresql:// connection string in production.';
    if (enforceStrictSecrets) errors.push(msg);
    else if (isProduction || appEnv === 'staging') warnings.push(msg);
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
    throw new Error(`[FATAL STARTUP CONFIG ERROR] ${errors.join(' | ')}`);
  }

  if (warnings.length > 0 && !startupLogged) {
    console.warn(`[Dharmendra ERP Startup Warning] ${warnings.join(' | ')}`);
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
    strictProductionSecrets: enforceStrictSecrets,
    port,
    frontendUrl: cleanEnvValue(process.env.FRONTEND_URL) || cleanEnvValue(process.env.APP_URL),
    // Never hardcode privileged production identities in source code
    superDevEmail: normalizedSuperDevEmail,
    superDevMobile: normalizedSuperDevMobile,
    sessionSecret,
    sessionKeyVersion,
    previousSessionSecrets,
    databaseUrl: rawDatabaseUrl,
    directDatabaseUrl: rawDirectDatabaseUrl,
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
    console.info(
      `[Dharmendra ERP Startup] Env=${appEnv} | Strict=${enforceStrictSecrets} | Secrets=${secretsMode} | SessionKey=${sessionKeyVersion} | Db=${rawDatabaseUrl ? 'POSTGRES_CONFIGURED' : 'LOCAL_DEV_STORE'} | RateLimit=${cachedConfig.redisUrl ? 'REDIS_CONFIGURED' : 'MEMORY_DEV_FALLBACK'} | DailyRootPwd=REMOVED`
    );
    if (process.env.VERCEL === '1' && !hasValidSessionSecret) {
      console.error(
        '[Dharmendra ERP CRITICAL CONFIG] VERCEL=1 detected without a persistent SESSION_SECRET (>=32 chars). Each serverless instance generates a different random key in /tmp, causing valid sessions to fail signature checks across invocations. Set SESSION_SECRET in Vercel Project Settings -> Environment Variables and redeploy.'
      );
    }
  }

  return cachedConfig;
}
