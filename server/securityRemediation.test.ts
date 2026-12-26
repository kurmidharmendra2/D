import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { clearEnvCache, loadAndValidateEnv } from './envConfig.ts';
import {
  getErpStoreSync,
  hashSecret,
  initializeErpStore,
  issueActivationToken,
  redactSensitiveAuditText,
  resetStoreCacheForTests,
  saveErpStore,
  signSessionToken,
} from './erpStore.ts';
import { createErpRouter } from './erpRoutes.ts';
import { checkPostgresHealth } from './pgAdapter.ts';
import { buildPrivilegesForRole } from '../src/data/erpDemoSeed.ts';

const LIVE_STORE_PATH = path.resolve(process.cwd(), 'server', 'data', 'erp-store.json');
function sha256File(filePath: string): string {
  if (!fs.existsSync(filePath)) return 'MISSING';
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function httpJson(
  baseUrl: string,
  method: string,
  urlPath: string,
  options?: { token?: string; body?: unknown }
): Promise<{ status: number; json: Record<string, unknown>; headers: http.IncomingHttpHeaders }> {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { raw: text };
  }
  const headers: http.IncomingHttpHeaders = {};
  res.headers.forEach((v, k) => {
    headers[k] = v;
  });
  return { status: res.status, json, headers };
}

async function run(): Promise<void> {
  const liveHashBefore = sha256File(LIVE_STORE_PATH);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-remediation-test-'));

  const savedEnv = {
    ERP_DATA_DIR: process.env.ERP_DATA_DIR,
    APP_ENV: process.env.APP_ENV,
    NODE_ENV: process.env.NODE_ENV,
    SESSION_SECRET: process.env.SESSION_SECRET,
    BACKUP_ENCRYPTION_KEY: process.env.BACKUP_ENCRYPTION_KEY,
    DATABASE_URL: process.env.DATABASE_URL,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    AI_RATE_LIMIT_USER_PER_MIN: process.env.AI_RATE_LIMIT_USER_PER_MIN,
    AI_COOLDOWN_SECONDS: process.env.AI_COOLDOWN_SECONDS,
  };

  let server: http.Server | null = null;
  let passed = 0;

  try {
    process.env.ERP_DATA_DIR = tmpDir;
    process.env.APP_ENV = 'test';
    process.env.NODE_ENV = 'test';
    process.env.SESSION_SECRET = 'isolated-remediation-session-secret-0123456789abcdef';
    process.env.BACKUP_ENCRYPTION_KEY = 'isolated-remediation-backup-key-0123456789abcdef';
    delete process.env.DATABASE_URL;
    delete process.env.GEMINI_API_KEY;
    process.env.AI_RATE_LIMIT_USER_PER_MIN = '2';
    process.env.AI_COOLDOWN_SECONDS = '10';
    clearEnvCache();
    resetStoreCacheForTests();

    await initializeErpStore();
    const db = getErpStoreSync();
    const orgA = db.organisations[0].organisation_id;
    const orgB = 'ORG-TENANT-B';

    // Seed isolated Org A & Org B test users (no default password '123')
    const nowIso = new Date().toISOString();
    const zeroPrivs = buildPrivilegesForRole('GUEST_VIEWER');
    for (const key of Object.keys(zeroPrivs) as Array<keyof typeof zeroPrivs>) {
      zeroPrivs[key] = { view: false, add: false, edit: false, print: false, approve: false, delete: false };
    }

    const adminA = {
      id: 'usr-rem-admin-a',
      organisation_id: orgA,
      name: 'Remediation Admin A',
      email: 'admin-a@rem-test.local',
      department: 'IT & Administration',
      roleTitle: 'Super Admin',
      roleTemplate: 'SUPER_ADMIN' as const,
      status: 'ACTIVE' as const,
      isSuperAdmin: true,
      passwordHash: hashSecret('Adm!n123'),
      mustChangePassword: false,
      passwordLastChangedAt: nowIso,
      failedLoginAttempts: 0,
      lockedUntil: null,
      privileges: buildPrivilegesForRole('SUPER_ADMIN'),
      createdAt: nowIso,
    };
    const staffNoRightsA = {
      id: 'usr-rem-norights-a',
      organisation_id: orgA,
      name: 'Zero Rights User',
      email: 'norights-a@rem-test.local',
      department: 'Operations',
      roleTitle: 'Restricted',
      roleTemplate: 'GUEST_VIEWER' as const,
      status: 'ACTIVE' as const,
      passwordHash: hashSecret('NoRt1234'),
      mustChangePassword: false,
      passwordLastChangedAt: nowIso,
      failedLoginAttempts: 0,
      lockedUntil: null,
      privileges: zeroPrivs,
      createdAt: nowIso,
    };
    const pendingUserA = {
      id: 'usr-rem-pending-a',
      organisation_id: orgA,
      name: 'Pending Staff A',
      email: 'pending-a@rem-test.local',
      department: 'Warehouse',
      roleTitle: 'Operator',
      roleTemplate: 'STANDARD_OPERATOR' as const,
      status: 'PENDING_ADMIN_APPROVAL' as const,
      passwordHash: undefined,
      mustChangePassword: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      privileges: buildPrivilegesForRole('STANDARD_OPERATOR'),
      createdAt: nowIso,
    };
    const legacy123User = {
      id: 'usr-rem-legacy123',
      organisation_id: orgA,
      name: 'Legacy Default User',
      email: 'legacy123@rem-test.local',
      department: 'Warehouse',
      roleTitle: 'Operator',
      roleTemplate: 'STANDARD_OPERATOR' as const,
      status: 'ACTIVE' as const,
      passwordHash: hashSecret('123'),
      mustChangePassword: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      privileges: buildPrivilegesForRole('STANDARD_OPERATOR'),
      createdAt: nowIso,
    };
    const userOrgB = {
      id: 'usr-rem-admin-b',
      organisation_id: orgB,
      name: 'Tenant B Admin',
      email: 'admin-b@rem-test.local',
      department: 'IT & Administration',
      roleTitle: 'Super Admin',
      roleTemplate: 'SUPER_ADMIN' as const,
      status: 'ACTIVE' as const,
      isSuperAdmin: true,
      passwordHash: hashSecret('TenB!234'),
      mustChangePassword: false,
      passwordLastChangedAt: nowIso,
      failedLoginAttempts: 0,
      lockedUntil: null,
      privileges: buildPrivilegesForRole('SUPER_ADMIN'),
      createdAt: nowIso,
    };

    const nextDb = {
      ...db,
      organisations: [
        ...db.organisations,
        {
          organisation_id: orgB,
          name: 'Demo Tenant B',
          industry: 'Pharmaceutical Manufacturing',
          city: 'Demo City',
          gstin: '27DEMO0000B1Z5',
          createdAt: nowIso,
          createdByUserId: 'usr-rem-admin-b',
        },
      ],
      users: [...db.users, adminA, staffNoRightsA, pendingUserA, legacy123User, userOrgB],
      activeSessions: [],
    };
    saveErpStore(nextDb);

    // Helper to sign active server-registered session tokens
    const makeActiveToken = (u: { id: string; organisation_id: string }) => {
      const token = signSessionToken({ uid: u.id, orgId: u.organisation_id });
      const parts = token.split('.');
      const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as { sid: string; exp: number };
      const cur = getErpStoreSync();
      saveErpStore({
        ...cur,
        activeSessions: [
          ...(cur.activeSessions ?? []),
          {
            sid: payload.sid,
            userId: u.id,
            organisation_id: u.organisation_id,
            createdAt: new Date().toISOString(),
            lastActiveAt: new Date().toISOString(),
            expiresAt: new Date(payload.exp * 1000).toISOString(),
          },
        ],
      });
      return token;
    };

    const adminAToken = makeActiveToken(adminA);
    const noRightsToken = makeActiveToken(staffNoRightsA);
    const tenantBToken = makeActiveToken(userOrgB);

    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use('/api', createErpRouter());
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const port = (server!.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Unauthenticated /api/assistant/ask -> 401
    const unauthAsk = await httpJson(baseUrl, 'POST', '/api/assistant/ask', { body: { question: 'hi' } });
    assert.equal(unauthAsk.status, 401, 'Unauthenticated AI ask must return 401');
    passed += 1;

    // 2. Unauthenticated /api/assistant/tts -> 401
    const unauthTts = await httpJson(baseUrl, 'POST', '/api/assistant/tts', { body: { text: 'hello' } });
    assert.equal(unauthTts.status, 401, 'Unauthenticated AI tts must return 401');
    passed += 1;

    // 3. Unauthorized AI request (zero view rights) -> 403
    const forbiddenAsk = await httpJson(baseUrl, 'POST', '/api/assistant/ask', {
      token: noRightsToken,
      body: { question: 'Show revenue' },
    });
    assert.equal(forbiddenAsk.status, 403, 'User with zero view rights must be denied AI access');
    passed += 1;

    // 4. Authenticated authorized AI request passes auth (503 since no GEMINI_API_KEY in test env)
    const authedAsk1 = await httpJson(baseUrl, 'POST', '/api/assistant/ask', {
      token: adminAToken,
      body: { question: 'Check stock status' },
    });
    assert.ok(
      authedAsk1.status === 503 || authedAsk1.status === 200,
      `Expected 503/200 for authorized AI request, got ${authedAsk1.status}`
    );
    passed += 1;

    // 5. AI per-user rate limit & cooldown -> 429
    await httpJson(baseUrl, 'POST', '/api/assistant/ask', {
      token: adminAToken,
      body: { question: 'Check stock again' },
    });
    const rateLimitedAsk = await httpJson(baseUrl, 'POST', '/api/assistant/ask', {
      token: adminAToken,
      body: { question: 'Third request triggers limit' },
    });
    assert.equal(rateLimitedAsk.status, 429, 'AI endpoint must enforce per-user rate limit with 429');
    assert.ok(rateLimitedAsk.headers['retry-after'], '429 response must include Retry-After header');
    passed += 1;

    // 6. Cross-tenant access blocked (Org A cannot read Org B workspace/users)
    const crossTenantWs = await httpJson(baseUrl, 'GET', `/api/erp/workspace?orgId=${orgB}`, {
      token: adminAToken,
    });
    assert.equal(crossTenantWs.status, 200);
    assert.equal(
      crossTenantWs.json.activeOrgId,
      orgA,
      'Non-root Org A user must stay strictly locked to Org A even when passing ?orgId=ORG-B'
    );
    const crossTenantUsers = await httpJson(baseUrl, 'GET', `/api/erp/users?orgId=${orgB}`, {
      token: adminAToken,
    });
    const listedUsers = (crossTenantUsers.json.users as Array<{ organisation_id: string }>) || [];
    assert.ok(
      listedUsers.every((u) => u.organisation_id === orgA),
      'Org A admin must never see Org B users'
    );
    // Ensure Org B token cannot approve Org A pending user
    const crossApprove = await httpJson(baseUrl, 'POST', `/api/erp/users/${pendingUserA.id}/approve`, {
      token: tenantBToken,
      body: { orgId: orgA, department: 'Warehouse', roleTemplate: 'STANDARD_OPERATOR' },
    });
    assert.equal(crossApprove.status, 404, 'Org B admin must not be able to approve Org A user');
    passed += 1;

    // 7. Default password '123' cannot authenticate even if legacy hash existed
    const legacyLogin = await httpJson(baseUrl, 'POST', '/api/auth/login-password', {
      body: { organisationId: orgA, identifier: 'legacy123@rem-test.local', password: '123' },
    });
    assert.equal(legacyLogin.status, 401, 'Default password "123" must never be accepted at login');
    passed += 1;

    // 8. Activation token flow: issued (hashed in DB, plaintext never stored), redeemed once, rejects reuse & expiry
    const approveRes = await httpJson(baseUrl, 'POST', `/api/erp/users/${pendingUserA.id}/approve`, {
      token: adminAToken,
      body: { orgId: orgA, department: 'Warehouse', roleTemplate: 'STANDARD_OPERATOR' },
    });
    assert.equal(approveRes.status, 200);
    const plainActToken = String(approveRes.json.activationToken || '');
    assert.ok(plainActToken.length >= 32, 'Approve must issue cryptographically strong single-use activation token');

    const rawStoreAfterIssue = fs.readFileSync(path.join(tmpDir, 'erp-store.json'), 'utf8');
    assert.equal(
      rawStoreAfterIssue.includes(plainActToken),
      false,
      'Plaintext activation token must NEVER be stored on disk'
    );

    // Reject weak '123' during activation
    const weakActivate = await httpJson(baseUrl, 'POST', '/api/auth/activate', {
      body: { token: plainActToken, newPassword: '123' },
    });
    assert.equal(weakActivate.status, 400, 'Activation must reject default password "123"');

    // Valid activation succeeds
    const okActivate = await httpJson(baseUrl, 'POST', '/api/auth/activate', {
      body: { token: plainActToken, newPassword: 'Valid!89' },
    });
    assert.equal(okActivate.status, 200, 'Valid activation token must activate account');

    // Reuse of same token rejected
    const reuseActivate = await httpJson(baseUrl, 'POST', '/api/auth/activate', {
      body: { token: plainActToken, newPassword: 'Other!90' },
    });
    assert.equal(reuseActivate.status, 401, 'Reused activation token must be rejected');

    // Expired token rejected
    const curDb = getErpStoreSync();
    const expiredIssued = issueActivationToken(curDb, {
      userId: pendingUserA.id,
      organisationId: orgA,
      createdByUserId: adminA.id,
      ttlHours: 1,
    });
    const expiredTokens = expiredIssued.nextTokens.map((t, idx) =>
      idx === 0 ? { ...t, expiresAt: new Date(Date.now() - 60_000).toISOString() } : t
    );
    saveErpStore({ ...curDb, activationTokens: expiredTokens });
    const expiredActivate = await httpJson(baseUrl, 'POST', '/api/auth/activate', {
      body: { token: expiredIssued.plainToken, newPassword: 'Valid!91' },
    });
    assert.equal(expiredActivate.status, 401, 'Expired activation token must be rejected');
    passed += 1;

    // 9. Strict production fails closed without DATABASE_URL / valid secrets
    const prevEnv = process.env.APP_ENV;
    const prevStrict = process.env.STRICT_PRODUCTION_SECRETS;
    const prevDb = process.env.DATABASE_URL;
    process.env.APP_ENV = 'production';
    process.env.STRICT_PRODUCTION_SECRETS = 'true';
    delete process.env.DATABASE_URL;
    clearEnvCache();
    assert.throws(() => loadAndValidateEnv(), /DATABASE_URL/, 'Strict production must fail closed without DATABASE_URL');
    process.env.APP_ENV = prevEnv;
    if (prevStrict !== undefined) process.env.STRICT_PRODUCTION_SECRETS = prevStrict;
    else delete process.env.STRICT_PRODUCTION_SECRETS;
    if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
    clearEnvCache();
    const pgCheck = await checkPostgresHealth();
    assert.equal(pgCheck.ok, false, 'checkPostgresHealth must report false when DATABASE_URL is absent');
    passed += 1;

    // 10. Audit log redaction strips secrets/tokens/URLs
    const redacted = redactSensitiveAuditText(
      'DATABASE_URL=postgresql://admin:supersecret@db.host/erp token=abc123def Bearer eyJhbGciOiJIUzI1NiJ9.sig'
    );
    assert.equal(redacted.includes('supersecret'), false, 'Database password must be redacted');
    assert.equal(redacted.includes('abc123def'), false, 'Token value must be redacted');
    assert.equal(redacted.includes('eyJhbGci'), false, 'Bearer token must be redacted');
    passed += 1;

    // 11. Confidential screenshots directory removed
    const screenshotsDir = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
    assert.equal(fs.existsSync(screenshotsDir), false, 'public/assets/aistudio must be completely removed');
    passed += 1;

    // 12. Live erp-store.json completely unchanged
    const liveHashAfter = sha256File(LIVE_STORE_PATH);
    assert.equal(liveHashAfter, liveHashBefore, 'Live server/data/erp-store.json must remain untouched by tests');
    passed += 1;

    console.log(`securityRemediation.test.ts: ${passed}/12 checks PASSED`);
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    clearEnvCache();
    resetStoreCacheForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('securityRemediation.test.ts FAILED:', err);
  process.exit(1);
});
