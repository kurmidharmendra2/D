import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { buildPrivilegesForRole, createDemoSeedData } from '../src/data/erpDemoSeed.ts';
import type { ErpUser, WarehouseStockBatch } from '../src/types/erp.ts';
import {
  BadRequestError,
  ConflictError,
  executeServerErpMutation,
  resolveMutationDomain,
} from './erpMutations.ts';
import { createExpressApp } from './app.ts';

function makeOrgAdmin(orgId: string): ErpUser {
  return {
    id: 'usr-p1-admin',
    name: 'Part1 Admin',
    email: 'p1admin@test.invalid',
    mobile: '+919999900011',
    department: 'Corporate',
    roleTitle: 'Org Super Admin',
    roleTemplate: 'SUPER_ADMIN',
    organisation_id: orgId,
    status: 'ACTIVE',
    isGuest: false,
    isSuperDeveloper: false,
    privileges: {
      ...buildPrivilegesForRole('SUPER_ADMIN'),
      fi: { view: true, add: true, edit: true, delete: false, print: true, approve: true },
      wm: { view: true, add: true, edit: true, delete: false, print: true, approve: true },
    },
    createdAt: new Date().toISOString(),
  };
}

function makeStandardUser(orgId: string, id = 'usr-p1-std'): ErpUser {
  return {
    id,
    name: 'Part1 Operator',
    email: 'p1op@test.invalid',
    mobile: '+919999900022',
    department: 'Warehouse',
    roleTitle: 'Store Officer',
    roleTemplate: 'WAREHOUSE_OFFICER',
    organisation_id: orgId,
    status: 'ACTIVE',
    isGuest: false,
    isSuperDeveloper: false,
    privileges: {
      ...buildPrivilegesForRole('STANDARD_OPERATOR'),
      fi: { view: true, add: true, edit: true, delete: false, print: false, approve: false },
      wm: { view: true, add: true, edit: true, delete: false, print: false, approve: false },
    },
    createdAt: new Date().toISOString(),
  };
}

async function main() {
  let passed = 0;
  const run = async (label: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS [${passed}]: ${label}`);
  };

  // 1. Domain modularization routing check
  await run('resolveMutationDomain routes all 5 extracted domains cleanly', () => {
    assert.equal(resolveMutationDomain('createPo'), 'mm');
    assert.equal(resolveMutationDomain('transferStockStore'), 'mm');
    assert.equal(resolveMutationDomain('createGlEntry'), 'fico');
    assert.equal(resolveMutationDomain('verifyMiroInvoice'), 'fico');
    assert.equal(resolveMutationDomain('createSop'), 'qm');
    assert.equal(resolveMutationDomain('advanceChangeControl'), 'qm');
    assert.equal(resolveMutationDomain('createTrainingRecord'), 'hcm');
    assert.equal(resolveMutationDomain('generateFnfSettlement'), 'hcm');
    assert.equal(resolveMutationDomain('saveLabelTemplate'), 'governance');
    assert.equal(resolveMutationDomain('superAdminOverrideDelete'), 'governance');
  });

  // 2. Duplicate GL posting blocked (HTTP 409 ConflictError) while paired double-entry allowed
  await run('Duplicate GL line blocked with ConflictError; paired offsetting line allowed', () => {
    const db0 = createDemoSeedData();
    const orgId = db0.organisations[0].organisation_id;
    const actor = makeOrgAdmin(orgId);
    const first = executeServerErpMutation({
      db: db0,
      user: actor,
      orgId,
      actionName: 'createGlEntry',
      payload: {
        entryNumber: 'JV-2026-P1-DUP',
        postingDate: '2026-12-29',
        accountCode: '510100',
        accountName: 'Test Expense',
        debit: 1500,
        credit: 0,
        narration: 'Primary DR line',
      },
    });
    // Opposite offsetting line with SAME entryNumber must be allowed
    const second = executeServerErpMutation({
      db: first.db,
      user: actor,
      orgId,
      actionName: 'createGlEntry',
      payload: {
        entryNumber: 'JV-2026-P1-DUP',
        postingDate: '2026-12-29',
        accountCode: '210100',
        accountName: 'Accounts Payable',
        debit: 0,
        credit: 1500,
        narration: 'Offsetting CR line',
      },
    });
    assert.equal(second.db.glEntries.filter((g) => g.entryNumber === 'JV-2026-P1-DUP').length, 2);
    // Exact duplicate must be rejected with 409 ConflictError
    assert.throws(
      () =>
        executeServerErpMutation({
          db: second.db,
          user: actor,
          orgId,
          actionName: 'createGlEntry',
          payload: {
            entryNumber: 'JV-2026-P1-DUP',
            postingDate: '2026-12-29',
            accountCode: '510100',
            accountName: 'Test Expense',
            debit: 1500,
            credit: 0,
            narration: 'Duplicate retry',
          },
        }),
      ConflictError
    );
  });

  // 3. Invalid destination store, same-store same-bin no-op, and over-quantity transfer blocked
  await run('transferStockStore rejects invalid store, no-op transfer, and excess quantity', () => {
    const db0 = createDemoSeedData();
    const orgId = db0.organisations[0].organisation_id;
    const actor = makeStandardUser(orgId);
    const batch: WarehouseStockBatch = {
      id: 'stk-p1-1',
      organisation_id: orgId,
      materialCode: 'RM-P1-01',
      materialName: 'Test API',
      materialType: 'RM',
      batchNumber: 'B-P1-01',
      rackZone: 'RM-STORE',
      binLocation: 'RM-01',
      storeType: 'RM_STORE',
      qty: 50,
      uom: 'KG',
      reorderLevel: 10,
      unitCost: 100,
      receivedDate: '2026-01-10',
      mfgDate: '2025-12-01',
      expiryDate: '2028-12-31',
      qcStatus: 'UNRESTRICTED_USE',
    };
    const db1 = { ...db0, stockBatches: [batch, ...db0.stockBatches] };

    assert.throws(
      () =>
        executeServerErpMutation({
          db: db1,
          user: actor,
          orgId,
          actionName: 'transferStockStore',
          payload: { batchId: batch.id, qty: 10, toStore: 'BOGUS_STORE', toBin: 'BG-01' },
        }),
      BadRequestError
    );

    assert.throws(
      () =>
        executeServerErpMutation({
          db: db1,
          user: actor,
          orgId,
          actionName: 'transferStockStore',
          payload: { batchId: batch.id, qty: 10, toStore: 'RM_STORE', toBin: 'RM-01' },
        }),
      BadRequestError
    );

    assert.throws(
      () =>
        executeServerErpMutation({
          db: db1,
          user: actor,
          orgId,
          actionName: 'transferStockStore',
          payload: { batchId: batch.id, qty: 99, toStore: 'APPROVED_STORE', toBin: 'AP-01' },
        }),
      BadRequestError
    );

    const ok = executeServerErpMutation({
      db: db1,
      user: actor,
      orgId,
      actionName: 'transferStockStore',
      payload: { batchId: batch.id, qty: 20, toStore: 'APPROVED_STORE', toBin: 'AP-02' },
    });
    assert.equal(ok.db.stockBatches.find((b) => b.id === batch.id)?.qty, 30);
    assert.equal(
      ok.db.stockBatches.find((b) => b.storeType === 'APPROVED_STORE' && b.binLocation === 'AP-02')?.qty,
      20
    );
  });

  // 4. Cross-tenant isolation check on stock transfer and GL entry
  await run('Cross-tenant stock transfer is blocked', () => {
    const db0 = createDemoSeedData();
    const actorB = makeOrgAdmin('ORG-P1-OTHER');
    const batch = db0.stockBatches[0];
    assert(batch, 'Expected at least one seeded stock batch');
    assert.throws(
      () =>
        executeServerErpMutation({
          db: db0,
          user: actorB,
          orgId: 'ORG-P1-OTHER',
          actionName: 'transferStockStore',
          payload: { batchId: batch.id, qty: 1, toStore: 'QUARANTINE', toBin: 'Q-01' },
        }),
      BadRequestError
    );
  });

  // 5. Vercel Production fails closed when SESSION_SECRET or BACKUP_ENCRYPTION_KEY is missing
  await run('Vercel Production fails closed when SESSION_SECRET or BACKUP_ENCRYPTION_KEY is missing', () => {
    let threw = false;
    try {
      execFileSync(
        process.execPath,
        [
          '--import',
          'tsx',
          '-e',
          `import { loadAndValidateEnv } from './server/envConfig.ts'; loadAndValidateEnv();`,
        ],
        {
          env: {
            ...process.env,
            VERCEL: '1',
            VERCEL_ENV: 'production',
            NODE_ENV: 'production',
            APP_ENV: 'production',
            STRICT_PRODUCTION_SECRETS: 'false',
            SESSION_SECRET: '',
            BACKUP_ENCRYPTION_KEY: '',
            DATABASE_URL: '',
          },
          stdio: 'pipe',
        }
      );
    } catch (err) {
      threw = true;
      const stderr = String((err as { stderr?: Buffer }).stderr || '');
      assert(stderr.includes('FATAL STARTUP CONFIG ERROR'), `Unexpected stderr: ${stderr}`);
      assert(stderr.includes('SESSION_SECRET'), `Expected SESSION_SECRET error: ${stderr}`);
      assert(stderr.includes('BACKUP_ENCRYPTION_KEY'), `Expected BACKUP_ENCRYPTION_KEY error: ${stderr}`);
    }
    assert.equal(threw, true, 'Vercel Production must refuse startup without configured secrets');
  });

  // 6. Disallowed cross-origin POST is blocked with 403 CSRF_ORIGIN_BLOCKED
  await run('Disallowed cross-origin POST is rejected with 403 CSRF_ORIGIN_BLOCKED', async () => {
    const app = createExpressApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const addr = server.address() as { port: number };
      const resp = await fetch(`http://127.0.0.1:${addr.port}/api/auth/logout`, {
        method: 'POST',
        headers: {
          Origin: 'https://malicious-attacker.example',
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(resp.status, 403);
      const body = (await resp.json()) as { ok: boolean; code?: string };
      assert.equal(body.ok, false);
      assert.equal(body.code, 'CSRF_ORIGIN_BLOCKED');
    } finally {
      server.close();
    }
  });

  console.log(`\nALL ${passed} PART 1 REMEDIATION TESTS PASSED`);
}

main().catch((err) => {
  console.error('PART 1 REMEDIATION TEST FAILED:', err);
  process.exit(1);
});
