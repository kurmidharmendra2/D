import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createExpressApp } from './app.ts';
import { clearEnvCache } from './envConfig.ts';
import {
  SESSION_COOKIE_NAME,
  getErpStoreSync,
  hashSecret,
  initializeErpStore,
  resetStoreCacheForTests,
  saveErpStore,
  signSessionToken,
} from './erpStore.ts';

function sha256IfExists(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function listenTemp(app: ReturnType<typeof createExpressApp>): Promise<{
  server: http.Server;
  baseUrl: string;
}> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert(addr && typeof addr === 'object');
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function run() {
  const liveStorePath = path.resolve(process.cwd(), 'server', 'data', 'erp-store.json');
  const liveHashBefore = sha256IfExists(liveStorePath);

  const tmpDirA = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-org-sess-a-'));
  const tmpDirB = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-org-sess-b-'));
  const savedEnv = {
    ERP_DATA_DIR: process.env.ERP_DATA_DIR,
    SESSION_SECRET: process.env.SESSION_SECRET,
    SESSION_KEY_VERSION: process.env.SESSION_KEY_VERSION,
    SESSION_PREVIOUS_SECRETS: process.env.SESSION_PREVIOUS_SECRETS,
    BACKUP_ENCRYPTION_KEY: process.env.BACKUP_ENCRYPTION_KEY,
    DATABASE_URL: process.env.DATABASE_URL,
    VERCEL: process.env.VERCEL,
    APP_ENV: process.env.APP_ENV,
  };

  const capturedLogs: string[] = [];
  const origInfo = console.info;
  const origWarn = console.warn;
  console.info = (...args: unknown[]) => {
    capturedLogs.push(args.map((a) => String(a)).join(' '));
  };
  console.warn = (...args: unknown[]) => {
    capturedLogs.push(args.map((a) => String(a)).join(' '));
  };

  const persistentSecret = 'test-persistent-session-secret-key-9876543210-abcdef';
  const persistentBackupKey = 'test-persistent-backup-key-9876543210-abcdef-1234';
  const rootTestPwd = 'RootTest#91827!xZ';
  let server: http.Server | null = null;
  let passed = 0;

  try {
    // Setup isolated temp store with persistent SESSION_SECRET (proper Vercel configuration)
    process.env.ERP_DATA_DIR = tmpDirA;
    process.env.SESSION_SECRET = persistentSecret;
    process.env.SESSION_KEY_VERSION = 'v2';
    delete process.env.SESSION_PREVIOUS_SECRETS;
    process.env.BACKUP_ENCRYPTION_KEY = persistentBackupKey;
    delete process.env.DATABASE_URL;
    process.env.VERCEL = '0';
    process.env.APP_ENV = 'test';
    clearEnvCache();
    resetStoreCacheForTests();
    await initializeErpStore();

    const app = createExpressApp();
    const started = await listenTemp(app);
    server = started.server;
    const baseUrl = started.baseUrl;

    // Seed an active Super-Super Admin via the real bootstrap-claim endpoint
    const rootEmail = 'root-test@dharmendra-erp.example';
    const claimRes = await fetch(`${baseUrl}/api/root-auth/bootstrap-claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        name: 'Test Root Developer',
        email: rootEmail,
        password: rootTestPwd,
      }),
    });
    assert.equal(claimRes.status, 201, 'Expected bootstrap-claim 201 in isolated temp store');
    const db0 = getErpStoreSync();
    const superUser = db0.users.find((u) => u.isSuperDeveloper && u.roleTemplate === 'SUPER_SUPER_DEVELOPER');
    assert(superUser, 'Expected claimed Super-Super Admin account');
    let orgAdmin = db0.users.find((u) => u.roleTemplate === 'SUPER_ADMIN');
    if (!orgAdmin) {
      orgAdmin = {
        id: 'usr-test-org-admin',
        organisation_id: 'ORG-DEMO',
        name: 'Test Org Admin',
        email: 'org-admin-test@example.com',
        department: 'Executive Management',
        roleTitle: 'Super Admin',
        roleTemplate: 'SUPER_ADMIN',
        status: 'ACTIVE',
        isSuperAdmin: true,
        passwordHash: hashSecret('Org@9911'),
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
        privileges: db0.users[0]?.privileges || {},
        createdAt: new Date().toISOString(),
      };
      saveErpStore({ ...db0, users: [...db0.users, orgAdmin] });
    }

    // 1. Super-Super Admin login
    const loginRes = await fetch(`${baseUrl}/api/auth/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        identifier: superUser.email,
        password: rootTestPwd,
        isRootPortal: true,
      }),
    });
    assert.equal(loginRes.status, 200, 'Expected Super-Super Admin login 200');
    const loginJson = (await loginRes.json()) as { ok: boolean; token: string; user: { id: string } };
    assert.equal(loginJson.ok, true);
    assert(loginJson.token && loginJson.token.includes('.'));
    const setCookieHeader = loginRes.headers.get('set-cookie') || '';
    assert(setCookieHeader.includes(`${SESSION_COOKIE_NAME}=`), 'Expected HttpOnly session cookie');
    assert(setCookieHeader.includes('HttpOnly'), 'Cookie must be HttpOnly');
    assert(setCookieHeader.includes('SameSite=None'), 'Cookie must be SameSite=None');
    const cookiePair = setCookieHeader.split(';')[0];
    passed++;

    // 2. Simulate serverless cold start with SAME persistent SESSION_SECRET
    clearEnvCache();
    resetStoreCacheForTests();
    await initializeErpStore();

    // 3. Submit POST /api/erp/organisations with selected modules
    const selectedModules = ['dashboard', 'mm', 'wm', 'fi', 'hcm'];
    const createRes = await fetch(`${baseUrl}/api/erp/organisations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'x-vercel-id': 'test-corr-org-create-001',
        Authorization: `Bearer ${loginJson.token}`,
      },
      body: JSON.stringify({
        organisation_id: 'ORG-VERCEL-01',
        name: 'Apex Lifesciences Pvt Ltd',
        industry: 'Pharmaceuticals & Healthcare',
        city: 'Hyderabad',
        gstin: '36AAACN9001A1Z5',
        enabledModules: selectedModules,
        adminName: 'Primary Admin',
        adminEmail: 'admin@apex-test.example',
        adminPassword: 'Ab12@34!',
      }),
    });
    assert.equal(createRes.status, 200, 'Expected organisation registration 200 with persistent SESSION_SECRET');
    const createJson = (await createRes.json()) as {
      ok: boolean;
      organisation: { organisation_id: string; enabledModules: string[] };
      knownOrganisations: Array<{ organisation_id: string; enabledModules: string[] }>;
    };
    assert.equal(createJson.ok, true);
    assert.equal(createJson.organisation.organisation_id, 'ORG-VERCEL-01');
    for (const mod of selectedModules) {
      assert(createJson.organisation.enabledModules.includes(mod), `Expected module ${mod} persisted`);
    }
    assert(createJson.knownOrganisations.some((o) => o.organisation_id === 'ORG-VERCEL-01'));
    passed++;

    // 4. Verify cookie-only registration ALSO passes CSRF with X-Requested-With
    const cookieCreateRes = await fetch(`${baseUrl}/api/erp/organisations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Cookie: cookiePair,
      },
      body: JSON.stringify({
        organisation_id: 'ORG-VERCEL-02',
        name: 'Nova Chemicals Ltd',
        industry: 'Pharmaceuticals & Healthcare',
        city: 'Pune',
        gstin: '27AAACN9002A1Z5',
        enabledModules: ['wm', 'qm'],
        adminName: 'Nova Admin',
        adminEmail: 'admin@nova-test.example',
        adminPassword: 'Cd34@56!',
      }),
    });
    assert.equal(cookieCreateRes.status, 200, 'Expected cookie-authenticated org registration 200');
    passed++;

    // 5. Verify cookie-only state-changing request WITHOUT Origin or X-Requested-With is blocked (CSRF)
    const csrfBlockedRes = await fetch(`${baseUrl}/api/erp/organisations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
      },
      body: JSON.stringify({ organisation_id: 'ORG-BAD' }),
    });
    assert.equal(csrfBlockedRes.status, 403, 'Expected cookie POST without CSRF header/origin to fail 403');
    passed++;

    // 6. Verify workspace visibility and session persistence after cold start (refresh simulation)
    clearEnvCache();
    resetStoreCacheForTests();
    await initializeErpStore();
    const meRes = await fetch(`${baseUrl}/api/erp/me`, {
      headers: { Cookie: cookiePair },
    });
    assert.equal(meRes.status, 200, 'Expected session valid via cookie after cold start');
    const wsRes = await fetch(`${baseUrl}/api/erp/workspace?orgId=ORG-VERCEL-01`, {
      headers: { Authorization: `Bearer ${loginJson.token}` },
    });
    assert.equal(wsRes.status, 200, 'Expected workspace access to newly registered org');
    const wsJson = (await wsRes.json()) as { ok: boolean; activeOrgId: string };
    assert.equal(wsJson.activeOrgId, 'ORG-VERCEL-01');
    passed++;

    // 7. Duplicate org rejected with 409 (no partial duplicate created)
    const dupRes = await fetch(`${baseUrl}/api/erp/organisations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${loginJson.token}`,
      },
      body: JSON.stringify({
        organisation_id: 'ORG-VERCEL-01',
        name: 'Duplicate Org',
        industry: 'Pharmaceuticals & Healthcare',
        city: 'Delhi',
        enabledModules: ['wm'],
        adminName: 'Dup Admin',
        adminEmail: 'dup@apex-test.example',
        adminPassword: 'Ef56@78!',
      }),
    });
    assert.equal(dupRes.status, 409, 'Expected duplicate org 409');
    assert.equal(
      getErpStoreSync().organisations.filter((o) => o.organisation_id === 'ORG-VERCEL-01').length,
      1
    );
    passed++;

    // 8. Non-root role (SUPER_ADMIN) rejected with 403
    const nonRootToken = signSessionToken({
      uid: orgAdmin.id,
      orgId: orgAdmin.organisation_id,
      isSuperDeveloper: false,
    });
    const forbiddenRes = await fetch(`${baseUrl}/api/erp/organisations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${nonRootToken}`,
      },
      body: JSON.stringify({
        organisation_id: 'ORG-FORBID-01',
        name: 'Blocked Org',
        industry: 'Pharmaceuticals & Healthcare',
        adminName: 'Nope',
        adminEmail: 'nope@test.example',
        adminPassword: 'Gh78@90!',
      }),
    });
    assert.equal(forbiddenRes.status, 403, 'Expected SUPER_ADMIN org registration rejected with 403');
    passed++;

    // 9. Revoked session rejected with 401 SESSION_REVOKED
    const revokedToken = signSessionToken({
      uid: superUser.id,
      orgId: superUser.organisation_id,
      isSuperDeveloper: true,
      sid: 'sid-test-revoked-001',
    });
    const curr = getErpStoreSync();
    saveErpStore({
      ...curr,
      revokedSessionIds: ['sid-test-revoked-001', ...(curr.revokedSessionIds ?? [])],
    });
    const revokedRes = await fetch(`${baseUrl}/api/erp/organisations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${revokedToken}`,
      },
      body: JSON.stringify({ organisation_id: 'ORG-REV-01' }),
    });
    assert.equal(revokedRes.status, 401);
    const revokedJson = (await revokedRes.json()) as { code: string };
    assert.equal(revokedJson.code, 'SESSION_REVOKED');
    passed++;

    // 10. Expired session rejected with 401 SESSION_EXPIRED
    const expiredPayload = Buffer.from(
      JSON.stringify({
        sid: 'sid-test-exp-001',
        kv: 'v2',
        uid: superUser.id,
        orgId: superUser.organisation_id,
        isSuperDeveloper: true,
        iat: Date.now() - 24 * 60 * 60 * 1000,
        exp: Date.now() - 1000,
      }),
      'utf8'
    ).toString('base64url');
    const expSig = crypto.createHmac('sha256', persistentSecret).update(expiredPayload).digest('base64url');
    const expRes = await fetch(`${baseUrl}/api/erp/organisations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${expiredPayload}.${expSig}`,
      },
      body: JSON.stringify({ organisation_id: 'ORG-EXP-01' }),
    });
    assert.equal(expRes.status, 401);
    const expJson = (await expRes.json()) as { code: string };
    assert.equal(expJson.code, 'SESSION_EXPIRED');
    passed++;

    // 11. Exact Vercel multi-instance ephemeral SESSION_SECRET mismatch repro
    delete process.env.SESSION_SECRET;
    process.env.VERCEL = '1';
    process.env.ERP_DATA_DIR = tmpDirA;
    clearEnvCache();
    const instanceAToken = signSessionToken({
      uid: superUser.id,
      orgId: superUser.organisation_id,
      isSuperDeveloper: true,
    });
    // Switch to Lambda Instance B with a different /tmp directory & no SESSION_SECRET
    process.env.ERP_DATA_DIR = tmpDirB;
    clearEnvCache();
    const mismatchRes = await fetch(`${baseUrl}/api/erp/organisations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-vercel-id': 'test-corr-ephemeral-mismatch-999',
        Authorization: `Bearer ${instanceAToken}`,
      },
      body: JSON.stringify({ organisation_id: 'ORG-MISMATCH-01' }),
    });
    assert.equal(mismatchRes.status, 401, 'Expected 401 on cross-instance ephemeral secret mismatch');
    const mismatchJson = (await mismatchRes.json()) as { code: string; error: string };
    assert.equal(mismatchJson.code, 'SESSION_SIGNATURE_MISMATCH_EPHEMERAL_KEY');
    passed++;

    // 12. Verify structured logs contain correlation IDs & outcomes and ZERO secrets/tokens/passwords
    const joined = capturedLogs.join('\n');
    assert(joined.includes('test-corr-org-create-001'), 'Expected correlation ID in org creation log');
    assert(joined.includes('test-corr-ephemeral-mismatch-999'), 'Expected correlation ID in mismatch log');
    assert(joined.includes('SIGNATURE_INVALID_EPHEMERAL_KEY'), 'Expected diagnostic failure category');
    assert(joined.includes(superUser.id), 'Expected non-secret internal userId in audit diag');
    assert(!joined.includes(loginJson.token), 'Logs must NEVER contain Bearer token');
    assert(!joined.includes(instanceAToken), 'Logs must NEVER contain ephemeral token');
    assert(!joined.includes(persistentSecret), 'Logs must NEVER contain SESSION_SECRET');
    assert(!joined.includes(rootTestPwd), 'Logs must NEVER contain passwords');
    passed++;

    // 13. Confirm live store untouched
    const liveHashAfter = sha256IfExists(liveStorePath);
    assert.equal(liveHashAfter, liveHashBefore, 'Live server/data/erp-store.json must remain untouched');
    passed++;

    console.info = origInfo;
    console.warn = origWarn;
    console.log(`PASS: ${passed}/12 orgRegistrationSession assertions passed.`);
  } finally {
    console.info = origInfo;
    console.warn = origWarn;
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    clearEnvCache();
    resetStoreCacheForTests();
    fs.rmSync(tmpDirA, { recursive: true, force: true });
    fs.rmSync(tmpDirB, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
