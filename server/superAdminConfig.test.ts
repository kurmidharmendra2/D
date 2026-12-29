import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function runSubprocess(envOverrides: Record<string, string | undefined>, code: string) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const [k, v] of Object.entries(envOverrides)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  const out = execFileSync(process.execPath, ['--import', 'tsx', '-e', code], {
    env,
    encoding: 'utf8',
    stdio: 'pipe',
  });
  return out.trim();
}

function runVercelRoute(envOverrides: Record<string, string | undefined>, url: string): { status: number; body: string } {
  const script = `
    import handler from './dist-server/api-app.js';
    let status = 200;
    const headers = {};
    const chunks = [];
    const req = { method: 'GET', url: ${JSON.stringify(url)}, headers: { host: 'erp.test.vercel.app' } };
    const res = {
      headersSent: false,
      set statusCode(v) { status = v; },
      get statusCode() { return status; },
      setHeader(k, v) { headers[k.toLowerCase()] = String(v); },
      getHeader(k) { return headers[k.toLowerCase()]; },
      once() {},
      end(chunk) { if (chunk) chunks.push(String(chunk)); this.headersSent = true; process.stdout.write('\\n__JSON__:' + JSON.stringify({ status, body: chunks.join('') }) + '\\n'); },
      write(chunk) { if (chunk) chunks.push(String(chunk)); },
      status(v) { status = v; return this; },
      json(obj) { this.setHeader('content-type', 'application/json'); this.end(JSON.stringify(obj)); },
    };
    handler(req, res).catch((err) => { process.stdout.write('\\n__JSON__:' + JSON.stringify({ status: 500, body: String(err) }) + '\\n'); });
  `;
  const raw = runSubprocess(envOverrides, script);
  const line = raw.split(/\r?\n/).find((l) => l.startsWith('__JSON__:'));
  assert(line, `Missing JSON marker in subprocess output: ${raw}`);
  return JSON.parse(line.slice('__JSON__:'.length)) as { status: number; body: string };
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-sa-cfg-'));
  let passed = 0;
  const test = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS [${passed}]: ${name}`);
  };

  try {
    // 1. Missing SESSION_SECRET -> exact safe diagnostics, no secret values leaked
    await test('Missing SESSION_SECRET reports MISSING, mfaService NOT READY, productionConfiguration NOT READY', () => {
      const raw = runSubprocess(
        {
          VERCEL: '1',
          VERCEL_ENV: 'production',
          NODE_ENV: 'production',
          APP_ENV: 'production',
          DATABASE_URL: 'postgresql://postgres.ref:RealPwd99@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
          SESSION_SECRET: '',
          BACKUP_ENCRYPTION_KEY: crypto.randomBytes(24).toString('hex'),
          ERP_DATA_DIR: path.join(tmpDir, 't1'),
        },
        `import { getSafeConfigDiagnostics } from './server/envConfig.ts'; console.log(JSON.stringify(getSafeConfigDiagnostics()));`
      );
      assert(!raw.includes('RealPwd99'), 'Diagnostics must never leak DB password');
      const d = JSON.parse(raw);
      assert.equal(d.database, 'CONFIGURED');
      assert.equal(d.sessionSecret, 'MISSING');
      assert.equal(d.backupEncryptionKey, 'VALID');
      assert.equal(d.mfaService, 'NOT READY');
      assert.equal(d.productionConfiguration, 'NOT READY');
      assert.deepEqual(d.missingVariables, ['SESSION_SECRET']);
    });

    // 2. Short BACKUP_ENCRYPTION_KEY -> names ONLY BACKUP_ENCRYPTION_KEY in 503 error & /api/health returns diagnostics
    await test('Short BACKUP_ENCRYPTION_KEY reports INVALID specifically and /api/health exposes safe diagnostics', () => {
      const env = {
        VERCEL: '1',
        VERCEL_ENV: 'production',
        NODE_ENV: 'production',
        APP_ENV: 'production',
        DATABASE_URL: 'postgresql://postgres.ref:RealPwd99@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
        SESSION_SECRET: crypto.randomBytes(24).toString('hex'),
        BACKUP_ENCRYPTION_KEY: 'too-short-key',
        ERP_DATA_DIR: path.join(tmpDir, 't2'),
      };
      const loginResp = runVercelRoute(env, '/api/auth/organisations');
      assert.equal(loginResp.status, 503);
      assert(!loginResp.body.includes('too-short-key'), 'Never leak secret value');
      assert(!loginResp.body.includes('RealPwd99'), 'Never leak DB password');
      const loginJson = JSON.parse(loginResp.body);
      assert.equal(loginJson.code, 'SERVER_CONFIG_ERROR');
      assert(loginJson.message.includes('BACKUP_ENCRYPTION_KEY'), `Expected BACKUP_ENCRYPTION_KEY in message: ${loginJson.message}`);
      assert(!loginJson.message.includes('DATABASE_URL,'), 'Should not falsely blame DATABASE_URL');
      assert.equal(loginJson.configDiagnostics.backupEncryptionKey, 'INVALID');
      assert.equal(loginJson.configDiagnostics.sessionSecret, 'VALID');
      assert.equal(loginJson.configDiagnostics.database, 'CONFIGURED');

      const healthResp = runVercelRoute(env, '/api/health');
      assert.equal(healthResp.status, 200);
      const healthJson = JSON.parse(healthResp.body);
      assert.equal(healthJson.configDiagnostics.backupEncryptionKey, 'INVALID');
      assert.equal(healthJson.configDiagnostics.productionConfiguration, 'NOT READY');
    });

    // 3. Invalid placeholder DATABASE_URL (base) reports INVALID
    await test('Placeholder DATABASE_URL host "base" reports INVALID and NOT READY', () => {
      const raw = runSubprocess(
        {
          VERCEL: '1',
          VERCEL_ENV: 'production',
          DATABASE_URL: 'postgresql://postgres:secret@base:5432/postgres',
          SESSION_SECRET: crypto.randomBytes(24).toString('hex'),
          BACKUP_ENCRYPTION_KEY: crypto.randomBytes(24).toString('hex'),
        },
        `import { getSafeConfigDiagnostics } from './server/envConfig.ts'; console.log(JSON.stringify(getSafeConfigDiagnostics()));`
      );
      const d = JSON.parse(raw);
      assert.equal(d.database, 'INVALID');
      assert.equal(d.productionConfiguration, 'NOT READY');
      assert(d.invalidVariables.includes('DATABASE_URL'));
    });

    // 4. All valid env vars -> READY (and zero secret values leaked)
    await test('Valid DATABASE_URL + 32+ char secrets report READY across all checks', () => {
      const ss = crypto.randomBytes(24).toString('hex');
      const bk = crypto.randomBytes(24).toString('hex');
      const raw = runSubprocess(
        {
          VERCEL: '1',
          VERCEL_ENV: 'production',
          NODE_ENV: 'production',
          APP_ENV: 'production',
          DATABASE_URL: 'postgresql://postgres.ref:RealPwd99@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
          SESSION_SECRET: ss,
          BACKUP_ENCRYPTION_KEY: bk,
        },
        `import { getSafeConfigDiagnostics } from './server/envConfig.ts'; console.log(JSON.stringify(getSafeConfigDiagnostics()));`
      );
      assert(!raw.includes(ss) && !raw.includes(bk) && !raw.includes('RealPwd99'));
      const d = JSON.parse(raw);
      assert.equal(d.database, 'CONFIGURED');
      assert.equal(d.sessionSecret, 'VALID');
      assert.equal(d.backupEncryptionKey, 'VALID');
      assert.equal(d.mfaService, 'READY');
      assert.equal(d.productionConfiguration, 'READY');
      assert.deepEqual(d.missingVariables, []);
      assert.deepEqual(d.invalidVariables, []);
    });

    // 5. Unreachable DB check reports CONNECTION FAILED
    await test('Failed DB connectivity check reports database CONNECTION FAILED and NOT READY', () => {
      const raw = runSubprocess(
        {
          DATABASE_URL: 'postgresql://postgres.ref:RealPwd99@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
          SESSION_SECRET: crypto.randomBytes(24).toString('hex'),
          BACKUP_ENCRYPTION_KEY: crypto.randomBytes(24).toString('hex'),
        },
        `import { getSafeConfigDiagnostics } from './server/envConfig.ts'; console.log(JSON.stringify(getSafeConfigDiagnostics({ dbCheckAttempted: true, dbConnected: false })));`
      );
      const d = JSON.parse(raw);
      assert.equal(d.database, 'CONNECTION FAILED');
      assert.equal(d.productionConfiguration, 'NOT READY');
    });

    // 6. Alternate POSTGRES_URL hint when DATABASE_URL is missing
    await test('Alternate POSTGRES_URL triggers safe informational hint without silently substituting DATABASE_URL', () => {
      const raw = runSubprocess(
        {
          DATABASE_URL: '',
          POSTGRES_URL: 'postgresql://postgres:secret@host.example.com:5432/postgres',
          SESSION_SECRET: crypto.randomBytes(24).toString('hex'),
          BACKUP_ENCRYPTION_KEY: crypto.randomBytes(24).toString('hex'),
        },
        `import { getSafeConfigDiagnostics } from './server/envConfig.ts'; console.log(JSON.stringify(getSafeConfigDiagnostics()));`
      );
      assert(!raw.includes('secret'));
      const d = JSON.parse(raw);
      assert.equal(d.database, 'MISSING');
      assert(d.databaseIssues.some((i: string) => i.includes('POSTGRES_URL')));
    });

    console.log(`\nALL ${passed} SUPER-SUPER ADMIN CONFIG DIAGNOSTIC TESTS PASSED`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('SUPER ADMIN CONFIG TEST FAILED:', err);
  process.exit(1);
});
