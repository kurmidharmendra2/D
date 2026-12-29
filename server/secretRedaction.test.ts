import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { createExpressApp } from './app.ts';
import { clearEnvCache, getPublicConfigDiagnostics } from './envConfig.ts';
import { buildErrorEnvelope, sanitizeErrorForLog } from './apiResponse.ts';
import {
  redactError,
  redactObject,
  redactSecrets,
  SENSITIVE_ENV_VAR_NAMES,
} from './secretRedactor.ts';

async function main() {
  let passed = 0;
  const run = async (label: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS [${passed}]: ${label}`);
  };

  const savedEnv = {
    SESSION_SECRET: process.env.SESSION_SECRET,
    SESSION_PREVIOUS_SECRETS: process.env.SESSION_PREVIOUS_SECRETS,
    BACKUP_ENCRYPTION_KEY: process.env.BACKUP_ENCRYPTION_KEY,
    DATABASE_URL: process.env.DATABASE_URL,
    FAST2SMS_API_KEY: process.env.FAST2SMS_API_KEY,
    SMTP_PASS: process.env.SMTP_PASS,
  };

  const fakeSessionSecret = 'unit-test-session-secret-9988776655443322';
  const fakePrevSecret = 'unit-test-prev-secret-1122334455667788';
  const fakeBackupKey = 'unit-test-backup-key-aabbccddeeff001122';
  const fakeDbPassword = 'Sup3rSecretDbPwd!@2026';
  const fakeFast2SmsKey = 'fast2sms-secret-token-xyz-9876543210';
  const fakeSmtpPass = 'smtp-app-password-abcd1234efgh';

  try {
    // 1. redactSecrets masks DB URLs, passwords, tokens, API keys, JWTs, hex keys, and live env values
    await run('redactSecrets strips connection strings, credentials, tokens, API keys, and active env secrets', () => {
      process.env.SESSION_SECRET = fakeSessionSecret;
      process.env.SESSION_PREVIOUS_SECRETS = `v1:${fakePrevSecret}`;
      process.env.BACKUP_ENCRYPTION_KEY = fakeBackupKey;
      process.env.DATABASE_URL = `postgresql://postgres.proj:${encodeURIComponent(fakeDbPassword)}@aws-0-ap-south-1.pooler.supabase.com:6543/postgres`;
      process.env.FAST2SMS_API_KEY = fakeFast2SmsKey;
      process.env.SMTP_PASS = fakeSmtpPass;

      const sample = [
        `url=postgresql://admin:${encodeURIComponent(fakeDbPassword)}@db.internal:5432/erp`,
        `redis=rediss://:redisSecretPass@cache.internal:6379`,
        `session=${fakeSessionSecret}`,
        `prev=${fakePrevSecret}`,
        `backup=${fakeBackupKey}`,
        `sms=${fakeFast2SmsKey}`,
        `smtp=${fakeSmtpPass}`,
        `auth=Bearer super.secret.bearer.token`,
        `jwt=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.abcd1234efgh`,
        `gemini=AIzaSyDummyTestKey1234567890abcdef`,
        `hex=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef`,
        `password=${fakeDbPassword}`,
      ].join(' | ');

      const redacted = redactSecrets(sample, { maxLength: 0 });
      assert(!redacted.includes(fakeDbPassword), 'Must redact raw DB password');
      assert(!redacted.includes(encodeURIComponent(fakeDbPassword)), 'Must redact URL-encoded DB password');
      assert(!redacted.includes(fakeSessionSecret), 'Must redact SESSION_SECRET value');
      assert(!redacted.includes(fakePrevSecret), 'Must redact rotated SESSION_PREVIOUS_SECRETS value');
      assert(!redacted.includes(fakeBackupKey), 'Must redact BACKUP_ENCRYPTION_KEY value');
      assert(!redacted.includes(fakeFast2SmsKey), 'Must redact FAST2SMS_API_KEY value');
      assert(!redacted.includes(fakeSmtpPass), 'Must redact SMTP_PASS value');
      assert(!redacted.includes('super.secret.bearer.token'), 'Must redact Bearer token');
      assert(!redacted.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'), 'Must redact JWT');
      assert(!redacted.includes('AIzaSyDummyTestKey1234567890abcdef'), 'Must redact Gemini key');
      assert(!redacted.includes('0123456789abcdef0123456789abcdef0123456789abcdef'), 'Must redact long hex key');
      assert(!redacted.includes('redisSecretPass'), 'Must redact Redis password');
    });

    // 2. redactError and sanitizeErrorForLog never include stack traces or secrets
    await run('redactError and sanitizeErrorForLog scrub Error messages and omit stack traces', () => {
      const err = new Error(`DB connect failed postgresql://user:${fakeDbPassword}@host:5432/db key=${fakeBackupKey}`);
      const cleaned = sanitizeErrorForLog(err);
      assert(!cleaned.includes(fakeDbPassword));
      assert(!cleaned.includes(fakeBackupKey));
      assert(!/\n\s+at\s+/.test(cleaned));
      assert.equal(cleaned, redactError(err, 320));
    });

    // 3. redactObject recursively redacts sensitive keys without mutating input
    await run('redactObject recursively redacts sensitive keys and string values', () => {
      const input = {
        service: 'erp',
        password: 'plain-password',
        nested: {
          sessionSecret: fakeSessionSecret,
          apiKey: 'secret-key-val',
          note: `failed using ${fakeFast2SmsKey}`,
        },
      };
      const out = redactObject(input);
      assert.equal(out.service, 'erp');
      assert.equal(out.password, '[REDACTED]');
      assert.equal(out.nested.sessionSecret, '[REDACTED]');
      assert.equal(out.nested.apiKey, '[REDACTED]');
      assert(!out.nested.note.includes(fakeFast2SmsKey));
      assert.equal(input.password, 'plain-password', 'Original input must not be mutated');
    });

    // 4. buildErrorEnvelope scrubs accidental secret leakage from API error messages
    await run('buildErrorEnvelope redacts accidental secrets in error messages', () => {
      const env = buildErrorEnvelope(
        'DB_ERROR',
        `Failed using ${fakeSessionSecret} and postgresql://u:${fakeDbPassword}@h:5432/d`,
        'err-id-1'
      );
      assert(!env.message.includes(fakeSessionSecret));
      assert(!env.message.includes(fakeDbPassword));
      assert(!env.error.message.includes(fakeSessionSecret));
      assert(!env.error.message.includes(fakeDbPassword));
    });

    // 5. getPublicConfigDiagnostics exposes only status enums and counts (zero env var names)
    await run('getPublicConfigDiagnostics leaks zero sensitive environment variable names', () => {
      const pub = getPublicConfigDiagnostics();
      const text = JSON.stringify(pub);
      for (const name of SENSITIVE_ENV_VAR_NAMES) {
        assert(!text.includes(name), `Public config diagnostics must not contain ${name}`);
      }
      assert.equal(typeof pub.missingCount, 'number');
      assert.equal(typeof pub.invalidCount, 'number');
      assert(['READY', 'NOT READY'].includes(pub.productionConfiguration));
    });

    // 6. Public HTTP endpoints (/api/health and /api/public/integrations-status) leak no secret names or values
    delete process.env.SESSION_SECRET;
    delete process.env.SESSION_PREVIOUS_SECRETS;
    delete process.env.BACKUP_ENCRYPTION_KEY;
    delete process.env.DATABASE_URL;
    delete process.env.FAST2SMS_API_KEY;
    delete process.env.SMTP_PASS;
    clearEnvCache();

    const app = createExpressApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;
    try {
      await run('/api/health leaks zero sensitive env var names even when unconfigured', async () => {
        const res = await fetch(`${base}/api/health`);
        assert.equal(res.status, 200);
        const body = await res.text();
        for (const name of SENSITIVE_ENV_VAR_NAMES) {
          assert(!body.includes(name), `/api/health must not contain ${name}`);
        }
        assert(!/postgres(?:ql)?:\/\/[^@]+:[^@]+@/i.test(body));
      });

      await run('/api/public/integrations-status leaks zero sensitive env var names', async () => {
        const res = await fetch(`${base}/api/public/integrations-status`);
        assert.equal(res.status, 200);
        const body = await res.text();
        for (const name of SENSITIVE_ENV_VAR_NAMES) {
          assert(!body.includes(name), `/api/public/integrations-status must not contain ${name}`);
        }
      });
    } finally {
      server.close();
    }

    // 7. Strict production config refuses missing secrets/DB URL and NEVER leaks provided bad secret values
    await run('Strict production startup fails closed without leaking invalid secret values', () => {
      const badSecret = 'too-short-bad-secret-value-xyz';
      const badDbPwd = 'BadProdDbPwd!99';
      let threw = false;
      try {
        execFileSync(
          process.execPath,
          ['--import', 'tsx', '-e', `import { loadAndValidateEnv } from './server/envConfig.ts'; loadAndValidateEnv();`],
          {
            env: {
              ...process.env,
              APP_ENV: 'production',
              NODE_ENV: 'production',
              STRICT_PRODUCTION_SECRETS: 'true',
              SESSION_SECRET: badSecret,
              BACKUP_ENCRYPTION_KEY: badSecret,
              DATABASE_URL: `postgresql://postgres:${badDbPwd}@invalid-placeholder:5432/postgres`,
            },
            stdio: 'pipe',
          }
        );
      } catch (err) {
        threw = true;
        const stderr = String((err as { stderr?: Buffer }).stderr || '');
        assert(stderr.includes('FATAL STARTUP CONFIG ERROR'));
        assert(!stderr.includes(badSecret), 'Must not leak invalid secret value in startup error');
        assert(!stderr.includes(badDbPwd), 'Must not leak invalid DB password in startup error');
      }
      assert.equal(threw, true, 'Strict production must refuse invalid config');
    });

    // 8. Production runtime disables LOCAL_DEV_STORE fallback
    await run('Production runtime sets localDevStoreAllowed=false', () => {
      const out = execFileSync(
        process.execPath,
        [
          '--import',
          'tsx',
          '-e',
          `import { loadAndValidateEnv } from './server/envConfig.ts'; const c = loadAndValidateEnv(); console.log(JSON.stringify({ localDevStoreAllowed: c.localDevStoreAllowed, isProduction: c.isProduction }));`,
        ],
        {
          env: {
            ...process.env,
            APP_ENV: 'production',
            NODE_ENV: 'production',
            STRICT_PRODUCTION_SECRETS: 'false',
            VERCEL: '',
            VERCEL_ENV: '',
            DATABASE_URL: '',
          },
          encoding: 'utf8',
          stdio: 'pipe',
        }
      );
      const lastLine = out.trim().split(/\r?\n/).pop() || '{}';
      const parsed = JSON.parse(lastLine) as { localDevStoreAllowed: boolean; isProduction: boolean };
      assert.equal(parsed.isProduction, true);
      assert.equal(parsed.localDevStoreAllowed, false);
    });

    console.log(`\nALL ${passed} SECRET REDACTION & CONFIG SAFETY REGRESSION TESTS PASSED`);
  } finally {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    clearEnvCache();
  }
}

main().catch((err) => {
  console.error('SECRET REDACTION TEST FAILED:', err);
  process.exit(1);
});
