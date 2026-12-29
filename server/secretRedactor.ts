/**
 * Centralized server-side secret redaction utility.
 * Strips database connection strings, passwords, JWTs, Bearer tokens, API keys,
 * encryption keys, and live sensitive environment variable values (including partial
 * key leaks) from logs, error messages, diagnostics, and API responses.
 */

export const SENSITIVE_ENV_VAR_NAMES = [
  'DATABASE_URL',
  'DIRECT_DATABASE_URL',
  'POSTGRES_URL',
  'SUPABASE_DB_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_ANON_KEY',
  'SESSION_SECRET',
  'SESSION_PREVIOUS_SECRETS',
  'BACKUP_ENCRYPTION_KEY',
  'SIGNING_PRIVATE_KEY',
  'SIGNING_KEY_REFERENCE',
  'SMTP_PASS',
  'SMTP_PASSWORD',
  'GMAIL_CLIENT_SECRET',
  'GMAIL_REFRESH_TOKEN',
  'GOOGLE_CLIENT_SECRET',
  'GEMINI_API_KEY',
  'FAST2SMS_API_KEY',
  'MSG91_AUTH_KEY',
  'WHATSAPP_ACCESS_TOKEN',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN',
  'REDIS_URL',
  'SENTRY_DSN',
  'RESEND_API_KEY',
] as const;

const SENSITIVE_OBJECT_KEY_PATTERN =
  /^(?:password|pass|pwd|secret|token|apikey|api_key|authorization|cookie|set-cookie|databaseurl|database_url|directdatabaseurl|direct_database_url|postgres_url|session_secret|sessionsecret|session_previous_secrets|backup_encryption_key|backupencryptionkey|signing_private_key|signingsecret|smtp_pass|gmail_client_secret|gmail_refresh_token|fast2sms_api_key|gemini_api_key|aws_secret_access_key|supabase_service_role_key|encryptedsecret|encrypted_secret|privatekey|private_key|credential|credentials|redis_url)$/i;

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collectActiveSecretValues(): string[] {
  const values = new Set<string>();
  for (const name of SENSITIVE_ENV_VAR_NAMES) {
    const raw = (process.env[name] || '').trim().replace(/^["']|["']$/g, '');
    if (!raw || (raw.startsWith('<') && raw.endsWith('>'))) continue;

    // For comma-separated rotated secrets (e.g. SESSION_PREVIOUS_SECRETS)
    if (name === 'SESSION_PREVIOUS_SECRETS') {
      for (const part of raw.split(',')) {
        const trimmed = part.trim();
        const colonIdx = trimmed.indexOf(':');
        const secret =
          colonIdx > 0 && colonIdx <= 16 && /^[a-zA-Z0-9._-]+$/.test(trimmed.slice(0, colonIdx))
            ? trimmed.slice(colonIdx + 1).trim()
            : trimmed;
        if (secret.length >= 8) values.add(secret);
      }
      continue;
    }

    // Extract password embedded inside connection URIs
    if (name === 'DATABASE_URL' || name === 'DIRECT_DATABASE_URL' || name === 'POSTGRES_URL' || name === 'REDIS_URL') {
      if (raw.length >= 8) values.add(raw);
      try {
        const parsed = new URL(raw);
        if (parsed.password && parsed.password.length >= 4) {
          values.add(parsed.password);
          try {
            const decoded = decodeURIComponent(parsed.password);
            if (decoded.length >= 4) values.add(decoded);
          } catch {
            // Keep encoded password only if decode fails
          }
        }
      } catch {
        // Invalid URI will still be masked by regex rules below
      }
      continue;
    }

    if (raw.length >= 8) {
      values.add(raw);
    }
  }
  // Sort longest first so full values are replaced before any shorter substring
  return Array.from(values).sort((a, b) => b.length - a.length);
}

/**
 * Redacts known secret formats, connection strings, tokens, and any live configured
 * secret values from an arbitrary text string.
 */
export function redactSecrets(input: string, options?: { maxLength?: number; redactEnvNames?: boolean }): string {
  if (!input) return '';
  let out = String(input);

  // 1. Mask live configured env values (including decoded URI passwords and rotated keys)
  for (const secretVal of collectActiveSecretValues()) {
    out = out.replace(new RegExp(escapeRegExp(secretVal), 'g'), '[REDACTED_SECRET]');
  }

  // 2. Mask well-known credential / connection string formats
  out = out
    .replace(/postgres(?:ql)?:\/\/[^\s'"<>]+/gi, '[REDACTED_DATABASE_URL]')
    .replace(/rediss?:\/\/[^\s'"<>]+/gi, '[REDACTED_REDIS_URL]')
    .replace(/mysql:\/\/[^\s'"<>]+/gi, '[REDACTED_DATABASE_URL]')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s'"<>]+/gi, '[REDACTED_DATABASE_URL]')
    .replace(/([?&](?:password|pwd|pass|secret|token|api_?key|access_?token|refresh_?token|auth)=)[^&\s'"<>]+/gi, '$1[REDACTED]')
    .replace(/\b(password|passwd|pwd|client_secret|smtp_pass|api_?key|secret_?key|access_?token|refresh_?token)\s*[=:]\s*[^\s&;,)'"]+/gi, '$1=[REDACTED]')
    .replace(/\b(user(?:name)?)\s*[=:]\s*[^\s&;,)'"]+/gi, '$1=[REDACTED]')
    .replace(/bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g, '[REDACTED_JWT]')
    .replace(/\b(?:AIza|sk-|ghp_|gho_|sb_secret_|AKIA|whsec_|ya29\.)[A-Za-z0-9._-]{10,}/g, '[REDACTED_KEY]')
    // Mask long opaque hex/base64url substrings (>=40 chars) that look like leaked raw keys
    .replace(/\b[A-Fa-f0-9]{48,}\b/g, '[REDACTED_HEX_KEY]');

  // 3. Optionally scrub sensitive environment variable names for public-facing responses
  if (options?.redactEnvNames) {
    for (const varName of SENSITIVE_ENV_VAR_NAMES) {
      out = out.replace(new RegExp(`\\b${varName}\\b`, 'g'), '[CONFIG_KEY]');
    }
  }

  const maxLen = options?.maxLength ?? 512;
  return maxLen > 0 && out.length > maxLen ? out.slice(0, maxLen) : out;
}

/**
 * Safely formats an unknown thrown Error or value for server logs without leaking
 * credentials, connection strings, stack traces, or live secret values.
 */
export function redactError(err: unknown, maxLength = 320): string {
  const raw = err instanceof Error ? `${err.name}: ${err.message}` : String(err || 'Unknown error');
  return redactSecrets(raw, { maxLength });
}

/**
 * Recursively clones plain objects/arrays while redacting sensitive keys and
 * scrubbing secret patterns from string values.
 */
export function redactObject<T>(value: T, depth = 0): T {
  if (depth > 8 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return redactSecrets(value, { maxLength: 0 }) as unknown as T;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactObject(item, depth + 1)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_OBJECT_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactObject(v, depth + 1);
    }
  }
  return out as T;
}
