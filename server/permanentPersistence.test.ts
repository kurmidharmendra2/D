import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createExpressApp } from './app.ts';
import { clearEnvCache } from './envConfig.ts';
import {
  getErpStoreSync,
  getPersistenceStatus,
  hashSecret,
  initializeErpStore,
  mergeConcurrentErpStates,
  resetStoreCacheForTests,
  saveErpStore,
  signSessionToken,
} from './erpStore.ts';
import { REQUIRED_PG_MIGRATIONS } from './pgAdapter.ts';
import type { ErpDatabaseState, Organisation } from '../src/types/erp.ts';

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

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-perm-persist-'));
  const savedEnv = {
    ERP_DATA_DIR: process.env.ERP_DATA_DIR,
    SESSION_SECRET: process.env.SESSION_SECRET,
    BACKUP_ENCRYPTION_KEY: process.env.BACKUP_ENCRYPTION_KEY,
    DATABASE_URL: process.env.DATABASE_URL,
    VERCEL: process.env.VERCEL,
    APP_ENV: process.env.APP_ENV,
  };

  let server: http.Server | null = null;
  const EXPECTED_CHECKS = 10;
  let passed = 0;

  try {
    // 1. Verify migrations 011 & 012 exist and are registered in REQUIRED_PG_MIGRATIONS
    assert(REQUIRED_PG_MIGRATIONS.includes('011_vercel_runtime_state.sql'));
    assert(REQUIRED_PG_MIGRATIONS.includes('012_permanent_org_persistence.sql'));
    for (const file of REQUIRED_PG_MIGRATIONS) {
      const sqlPath = path.resolve(process.cwd(), 'supabase', 'migrations', file);
      assert(fs.existsSync(sqlPath), `Missing migration SQL file: ${file}`);
    }
    const m012 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase', 'migrations', '012_permanent_org_persistence.sql'),
      'utf8'
    );
    assert(m012.includes('erp_organisations_registry'), 'Expected registry table in migration 012');
    assert(m012.includes('trg_prevent_erp_org_delete'), 'Expected accidental-delete guard trigger');
    passed++;

    // 2. Verify concurrent multi-instance merge NEVER silently drops orgs, users, audit logs, or revocations
    process.env.ERP_DATA_DIR = tmpDir;
    process.env.SESSION_SECRET = 'perm-persist-secret-key-0123456789-abcdef-xyz';
    process.env.BACKUP_ENCRYPTION_KEY = 'perm-persist-backup-key-0123456789-abcdef-xyz';
    delete process.env.DATABASE_URL;
    process.env.VERCEL = '0';
    process.env.APP_ENV = 'test';
    clearEnvCache();
    resetStoreCacheForTests();
    await initializeErpStore();

    const base = getErpStoreSync();
    const orgAlpha: Organisation = {
      organisation_id: 'ORG-ALPHA',
      name: 'Alpha Pharma Ltd',
      industry: 'Pharmaceuticals & Healthcare',
      gstin: '27AAACA1111A1Z1',
      city: 'Mumbai',
      enabledModules: ['dashboard', 'mm', 'wm'],
      createdAt: '2026-12-27T10:00:00.000Z',
      createdByUserId: 'usr-super-dev',
    };
    const orgBeta: Organisation = {
      organisation_id: 'ORG-BETA',
      name: 'Beta Biotech Pvt Ltd',
      industry: 'Pharmaceuticals & Healthcare',
      gstin: '29AAACB2222B1Z2',
      city: 'Bengaluru',
      enabledModules: ['dashboard', 'qm', 'pp'],
      createdAt: '2026-12-27T10:00:01.000Z',
      createdByUserId: 'usr-super-dev',
    };

    const remoteState: ErpDatabaseState = {
      ...base,
      organisations: [...base.organisations, orgAlpha],
      revokedSessionIds: ['sid-revoked-by-lambda-a'],
      auditLogs: [
        ...base.auditLogs,
        {
          id: 'aud-alpha-1',
          organisation_id: 'ORG-ALPHA',
          userId: 'usr-super-dev',
          userName: 'Root',
          userRole: 'Super-Super Developer',
          module: 'Super Admin Org Setup',
          action: 'CREATE',
          recordRef: 'ORG-ALPHA',
          oldValue: 'None',
          newValue: 'Registered Alpha',
          timestamp: '2026-12-27T10:00:00.000Z',
        },
      ],
    };
    const staleIncomingState: ErpDatabaseState = {
      ...base,
      organisations: [...base.organisations, orgBeta],
      revokedSessionIds: ['sid-revoked-by-lambda-b'],
      auditLogs: [
        ...base.auditLogs,
        {
          id: 'aud-beta-1',
          organisation_id: 'ORG-BETA',
          userId: 'usr-super-dev',
          userName: 'Root',
          userRole: 'Super-Super Developer',
          module: 'Super Admin Org Setup',
          action: 'CREATE',
          recordRef: 'ORG-BETA',
          oldValue: 'None',
          newValue: 'Registered Beta',
          timestamp: '2026-12-27T10:00:01.000Z',
        },
      ],
    };

    const merged = mergeConcurrentErpStates(remoteState, staleIncomingState);
    assert(merged.organisations.some((o) => o.organisation_id === 'ORG-ALPHA'), 'Must preserve ORG-ALPHA from Lambda A');
    assert(merged.organisations.some((o) => o.organisation_id === 'ORG-BETA'), 'Must preserve ORG-BETA from Lambda B');
    assert(merged.auditLogs.some((a) => a.id === 'aud-alpha-1'), 'Must preserve Alpha audit log');
    assert(merged.auditLogs.some((a) => a.id === 'aud-beta-1'), 'Must preserve Beta audit log');
    assert(merged.revokedSessionIds?.includes('sid-revoked-by-lambda-a'), 'Must keep revocation from Lambda A');
    assert(merged.revokedSessionIds?.includes('sid-revoked-by-lambda-b'), 'Must keep revocation from Lambda B');
    passed++;

    // 3. Verify Vercel without DATABASE_URL fails closed (503) instead of returning fake 200 OK
    const app = createExpressApp();
    const started = await listenTemp(app);
    server = started.server;
    const baseUrl = started.baseUrl;

    const rootPwd = 'PersistRoot#9921!';
    const claimRes = await fetch(`${baseUrl}/api/root-auth/bootstrap-claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        name: 'Persist Root',
        email: 'persist-root@example.com',
        password: rootPwd,
      }),
    });
    assert.equal(claimRes.status, 201);
    const rootUser = getErpStoreSync().users.find((u) => u.isSuperDeveloper)!;
    const rootToken = signSessionToken({
      uid: rootUser.id,
      orgId: rootUser.organisation_id,
      isSuperDeveloper: true,
    });

    process.env.VERCEL = '1';
    clearEnvCache();
    assert.equal(getPersistenceStatus().mode, 'VERCEL_MISSING_DATABASE_URL');

    const failClosedRes = await fetch(`${baseUrl}/api/erp/organisations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${rootToken}`,
      },
      body: JSON.stringify({
        organisation_id: 'ORG-FAKE-TMP',
        name: 'Should Not Save To Tmp',
        industry: 'Pharmaceuticals & Healthcare',
        enabledModules: ['dashboard', 'mm'],
        adminName: 'Admin',
        adminEmail: 'a@example.com',
        adminPassword: 'Ab12@34!',
      }),
    });
    assert.equal(failClosedRes.status, 503, 'VERCEL=1 without DATABASE_URL must fail closed with 503');
    const failClosedJson = (await failClosedRes.json()) as { code: string };
    assert.equal(failClosedJson.code, 'DATABASE_NOT_CONFIGURED');
    assert(
      !getErpStoreSync().organisations.some((o) => o.organisation_id === 'ORG-FAKE-TMP'),
      'Organisation must NOT be written to ephemeral memory'
    );
    passed++;

    // 4. Verify unreachable DATABASE_URL on VERCEL=1 refuses to seed demo data (prevents wiping real DB!)
    process.env.DATABASE_URL = 'postgresql://invalid:invalid@db.unreachable.invalid:5432/erp_unreachable';
    process.env.PG_SSL_MODE = 'disable';
    process.env.VERCEL = '1';
    clearEnvCache();
    resetStoreCacheForTests();
    await assert.rejects(
      () => initializeErpStore(),
      /FATAL DB LOAD ERROR/,
      'Must throw instead of overwriting DB with demo seed data when PostgreSQL read fails'
    );
    passed++;

    // 5. Verify local persistence across register -> logout -> login -> restart -> schema update -> cross-tenant isolation
    delete process.env.DATABASE_URL;
    delete process.env.PG_SSL_MODE;
    process.env.VERCEL = '0';
    clearEnvCache();
    resetStoreCacheForTests();
    await initializeErpStore();

    const regRes = await fetch(`${baseUrl}/api/erp/organisations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${rootToken}`,
      },
      body: JSON.stringify({
        organisation_id: 'ORG-PERM-01',
        name: 'Permanent Test Corp',
        industry: 'Pharmaceuticals & Healthcare',
        city: 'Ahmedabad',
        gstin: '24AAACP1234P1Z5',
        enabledModules: ['dashboard', 'mm', 'wm', 'fi'],
        adminName: 'Perm Admin',
        adminEmail: 'permadmin@corp.example',
        adminPassword: 'Pm12@34!',
      }),
    });
    assert.equal(regRes.status, 200);
    passed++;

    // Logout, clear store cache (server restart), log in again
    await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${rootToken}` },
    });
    resetStoreCacheForTests();
    await initializeErpStore();

    const listRes = await fetch(`${baseUrl}/api/auth/organisations`);
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as {
      knownOrganisations: Array<{ organisation_id: string; name: string }>;
    };
    assert(
      listJson.knownOrganisations.some((o) => o.organisation_id === 'ORG-PERM-01'),
      'Registered org must survive logout & server restart'
    );

    const login2Res = await fetch(`${baseUrl}/api/auth/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        organisationId: 'ORG-PERM-01',
        identifier: 'permadmin@corp.example',
        password: 'Pm12@34!',
      }),
    });
    assert.equal(login2Res.status, 200, 'Org Admin of newly registered org must log in after restart');
    const login2Json = (await login2Res.json()) as { token: string };

    // Cross-tenant isolation: ORG-PERM-01 admin CANNOT edit another org's schema
    const crossTenantRes = await fetch(`${baseUrl}/api/erp/organisations/ORG-DEMO/schema`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${login2Json.token}`,
      },
      body: JSON.stringify({ enabledModules: ['dashboard'] }),
    });
    assert.equal(crossTenantRes.status, 403, 'Cross-tenant schema modification must return 403');
    passed++;

    // Update own org schema & confirm audit trail records CREATE + UPDATE
    const updRes = await fetch(`${baseUrl}/api/erp/organisations/ORG-PERM-01/schema`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${login2Json.token}`,
      },
      body: JSON.stringify({
        enabledModules: ['dashboard', 'mm', 'wm', 'fi', 'qm'],
      }),
    });
    assert.equal(updRes.status, 200);
    resetStoreCacheForTests();
    await initializeErpStore();
    const afterDb = getErpStoreSync();
    const updatedOrg = afterDb.organisations.find((o) => o.organisation_id === 'ORG-PERM-01');
    assert(updatedOrg?.enabledModules?.includes('qm'), 'Updated module must persist across restart');
    assert(
      afterDb.auditLogs.some((a) => a.recordRef === 'ORG-PERM-01' && a.action === 'CREATE'),
      'CREATE audit entry must exist'
    );
    assert(
      afterDb.auditLogs.some((a) => a.recordRef === 'ORG-PERM-01' && a.action === 'UPDATE'),
      'UPDATE audit entry must exist'
    );
    passed++;

    // 6. Test Direct Create Active User for newly registered ORG-PERM-01 + accountResolver
    const { resolveAuthenticatedAccount } = await import('./accountResolver.ts');
    const rootClaims = {
      sid: 'sid-resolver-test',
      uid: rootUser.id,
      orgId: rootUser.organisation_id,
      isSuperDeveloper: true,
      iat: Date.now(),
      exp: Date.now() + 60_000,
    };
    const rootResolved = await resolveAuthenticatedAccount(rootClaims);
    assert(rootResolved.ok && rootResolved.context.isGlobalSuperSuperAdmin, 'Root must resolve as GLOBAL_SUPER_SUPER_ADMIN');

    // Missing UID must return ACCOUNT_NOT_FOUND, log ACCESS_DENIED audit, and NEVER auto-create a user
    const usersCountBefore = getErpStoreSync().users.length;
    const missingResolved = await resolveAuthenticatedAccount(
      { ...rootClaims, uid: 'usr-nonexistent-999' },
      { path: '/api/erp/users/direct-create' }
    );
    assert.equal(missingResolved.ok, false);
    if (!missingResolved.ok) assert.equal(missingResolved.code, 'ACCOUNT_NOT_FOUND');
    assert.equal(getErpStoreSync().users.length, usersCountBefore, 'Resolver must NEVER auto-create replacement accounts');
    assert(
      getErpStoreSync().auditLogs.some((a) => a.recordRef === 'usr-nonexistent-999' && a.action === 'ACCESS_DENIED'),
      'Account resolution failure must be recorded in auditLogs'
    );

    // Re-mint valid root session after logout above
    const freshRootToken = signSessionToken({
      uid: rootUser.id,
      orgId: rootUser.organisation_id,
      isSuperDeveloper: true,
    });

    // Fail-closed: VERCEL=1 without DATABASE_URL rejects direct-create with 503
    process.env.VERCEL = '1';
    clearEnvCache();
    const dcFailRes = await fetch(`${baseUrl}/api/erp/users/direct-create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${freshRootToken}`,
      },
      body: JSON.stringify({
        orgId: 'ORG-PERM-01',
        name: 'Blocked Vercel User',
        email: 'blocked@corp.example',
      }),
    });
    assert.equal(dcFailRes.status, 503, 'direct-create on VERCEL=1 without DATABASE_URL must return 503');
    process.env.VERCEL = '0';
    clearEnvCache();

    // Missing target org rejected cleanly
    const dcNoOrgRes = await fetch(`${baseUrl}/api/erp/users/direct-create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${freshRootToken}`,
      },
      body: JSON.stringify({
        orgId: 'ORG-DOES-NOT-EXIST',
        name: 'Ghost Org User',
        email: 'ghost@corp.example',
      }),
    });
    assert.equal(dcNoOrgRes.status, 400, 'direct-create with missing org must return 400');

    // Create active user in ORG-PERM-01
    const dcRes = await fetch(`${baseUrl}/api/erp/users/direct-create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${freshRootToken}`,
      },
      body: JSON.stringify({
        orgId: 'ORG-PERM-01',
        name: 'QA Lead Persistent',
        email: 'qalead@corp.example',
        department: 'Quality Control & QA',
        roleTemplate: 'QA_QC_LEAD',
        password: 'Qa12@34!',
      }),
    });
    assert.equal(dcRes.status, 200, 'Expected direct-create 200');
    resetStoreCacheForTests();
    await initializeErpStore();

    const usersListRes = await fetch(`${baseUrl}/api/erp/users?orgId=ORG-PERM-01`, {
      headers: { Authorization: `Bearer ${freshRootToken}` },
    });
    assert.equal(usersListRes.status, 200);
    const usersListJson = (await usersListRes.json()) as { users: Array<{ email?: string }> };
    assert(
      usersListJson.users.some((u) => u.email === 'qalead@corp.example'),
      'Directly created user must persist across server restart'
    );
    const staffLoginRes = await fetch(`${baseUrl}/api/auth/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        organisationId: 'ORG-PERM-01',
        identifier: 'qalead@corp.example',
        password: 'Qa12@34!',
      }),
    });
    assert.equal(staffLoginRes.status, 200, 'Directly created user must log in after restart');
    passed++;

    // 7. Confirm /api/health reports persistenceMode safely
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { persistenceMode: string };
    assert.equal(healthJson.persistenceMode, 'LOCAL_DEV_STORE');
    passed++;

    // 8. Live erp-store.json untouched
    assert.equal(sha256IfExists(liveStorePath), liveHashBefore, 'Live erp-store.json must remain untouched');
    passed++;

    // Ensure no unused hashSecret import warning
    assert(typeof hashSecret === 'function');

    assert.equal(passed, EXPECTED_CHECKS, 'permanentPersistence check count drifted from EXPECTED_CHECKS');
    console.log(`PASS: ${passed}/${EXPECTED_CHECKS} permanentPersistence assertions passed.`);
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
  console.error('FAIL:', err);
  process.exit(1);
});
