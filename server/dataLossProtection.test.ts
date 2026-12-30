import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createExpressApp } from './app.ts';
import { clearEnvCache } from './envConfig.ts';
import {
  flushPendingPostgresWrites,
  getCurrentStoreVersion,
  getErpStoreSync,
  initializeErpStore,
  resetStoreCacheForTests,
  runVersionedStoreMutation,
  saveErpStore,
  setRuntimeStateBackendForTests,
  type RuntimeStatePersistenceBackend,
} from './erpStore.ts';
import type { ErpDatabaseState, PurchaseOrder } from '../src/types/erp.ts';

function makePo(id: string, orgId: string, vendorName: string): PurchaseOrder {
  return {
    id,
    organisation_id: orgId,
    poNumber: id,
    vendorId: `VND-${id}`,
    vendorName,
    materialCode: 'MAT-001',
    materialName: 'API Raw Material',
    qty: 100,
    unit: 'KG',
    rate: 250,
    totalAmount: 25000,
    status: 'APPROVED',
    createdByUserId: 'usr-test-1',
    createdByName: 'Test Buyer',
    createdAt: '2026-12-30T10:00:00.000Z',
  } as unknown as PurchaseOrder;
}

function createInMemoryVersionedDb(initialPayload?: ErpDatabaseState) {
  let storedPayload: ErpDatabaseState | null = initialPayload ? structuredClone(initialPayload) : null;
  let storedVersion = initialPayload ? 1 : 0;
  let failMode: 'NONE' | 'ERROR' | 'CONFLICT' = 'NONE';
  let saveDelayMs = 0;
  let saveCount = 0;
  let lastCommittedBeforeReturn = false;
  const saveOrder: string[] = [];

  const backend: RuntimeStatePersistenceBackend = {
    async load() {
      if (!storedPayload) return { status: 'OK', found: false };
      return {
        status: 'OK',
        found: true,
        payload: structuredClone(storedPayload),
        version: storedVersion,
        updatedAt: new Date().toISOString(),
      };
    },
    async save(_key, payload, options) {
      saveCount += 1;
      const callNum = saveCount;
      lastCommittedBeforeReturn = false;
      if (saveDelayMs > 0) {
        await new Promise((r) => setTimeout(r, saveDelayMs));
      }
      if (failMode === 'ERROR') {
        return { ok: false, error: 'Simulated PostgreSQL outage during COMMIT.' };
      }
      if (failMode === 'CONFLICT') {
        return {
          ok: false,
          conflict: true,
          code: 'STALE_VERSION_CONFLICT',
          currentVersion: storedVersion + 1,
          currentPayload: storedPayload ? structuredClone(storedPayload) : undefined,
          error: `Simulated stale write conflict (expected ${options?.expectedVersion ?? 'none'}, found ${storedVersion + 1}).`,
        };
      }
      if (
        typeof options?.expectedVersion === 'number' &&
        storedPayload &&
        storedVersion !== options.expectedVersion
      ) {
        return {
          ok: false,
          conflict: true,
          code: 'STALE_VERSION_CONFLICT',
          currentVersion: storedVersion,
          currentPayload: structuredClone(storedPayload),
          error: `Stale state write rejected: expected version ${options.expectedVersion}, found version ${storedVersion}.`,
        };
      }
      storedVersion += 1;
      storedPayload = structuredClone(payload);
      saveOrder.push(`v${storedVersion}:call${callNum}`);
      lastCommittedBeforeReturn = true;
      return {
        ok: true,
        version: storedVersion,
        mergedPayload: structuredClone(storedPayload),
      };
    },
  };

  return {
    backend,
    getState: () => storedPayload,
    getVersion: () => storedVersion,
    getSaveCount: () => saveCount,
    getSaveOrder: () => [...saveOrder],
    wasCommittedBeforeReturn: () => lastCommittedBeforeReturn,
    setFailMode: (mode: 'NONE' | 'ERROR' | 'CONFLICT') => {
      failMode = mode;
    },
    setSaveDelayMs: (ms: number) => {
      saveDelayMs = ms;
    },
  };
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-dataloss-fix-'));
  const prevEnv = { ...process.env };
  let server: http.Server | null = null;
  let passed = 0;

  try {
    process.env.ERP_DATA_DIR = tmpDir;
    process.env.SESSION_SECRET = 'dataloss-test-secret-0123456789-abcdef-xyz';
    process.env.BACKUP_ENCRYPTION_KEY = 'dataloss-test-backup-0123456789-abcdef-xyz';
    delete process.env.DATABASE_URL;
    process.env.VERCEL = '0';
    process.env.APP_ENV = 'test';
    clearEnvCache();
    resetStoreCacheForTests();
    setRuntimeStateBackendForTests(null);
    await initializeErpStore();

    const base = getErpStoreSync();
    const orgId = base.organisations[0]?.organisation_id || 'ORG-DEMO';
    const poA = makePo('PO-ALPHA-001', orgId, 'Alpha Suppliers');
    const poB = makePo('PO-BETA-002', orgId, 'Beta Chemicals');

    // CHECK 1: Two stale copies saving different purchase orders MUST reject the stale write
    // instead of silently overwriting PO-ALPHA-001.
    const simDb = createInMemoryVersionedDb(base);
    const saveARes = await simDb.backend.save(
      'primary',
      { ...base, purchaseOrders: [...(base.purchaseOrders ?? []), poA] },
      { expectedVersion: 1 }
    );
    assert.equal(saveARes.ok, true, 'First write (v1 -> v2) must succeed');
    assert.equal(simDb.getVersion(), 2);

    const saveBRes = await simDb.backend.save(
      'primary',
      { ...base, purchaseOrders: [...(base.purchaseOrders ?? []), poB] },
      { expectedVersion: 1 }
    );
    assert.equal(saveBRes.ok, false, 'Stale write with expectedVersion=1 must be rejected');
    assert.equal(saveBRes.conflict, true, 'Rejection must be flagged as conflict');
    assert.equal(saveBRes.code, 'STALE_VERSION_CONFLICT');
    const storedAfterReject = new Set((simDb.getState()?.purchaseOrders ?? []).map((p) => p.id));
    assert(storedAfterReject.has('PO-ALPHA-001'), 'PO-ALPHA-001 must remain intact after stale write rejection');
    assert(!storedAfterReject.has('PO-BETA-002'), 'Stale PO-BETA-002 must NOT overwrite database before reload');
    passed += 1;
    console.log('PASS [1]: Stale concurrent write rejected with STALE_VERSION_CONFLICT (no silent overwrite)');

    // CHECK 2: Reload + re-apply via runVersionedStoreMutation preserves BOTH PO-ALPHA-001 and PO-BETA-002
    setRuntimeStateBackendForTests(simDb.backend);
    resetStoreCacheForTests();
    await initializeErpStore();

    // Inject a one-time external version bump between load and save to prove real retry behavior
    const realSave = simDb.backend.save;
    let simulatedBumpDone = false;
    const bumpingBackend: RuntimeStatePersistenceBackend = {
      load: simDb.backend.load,
      save: async (k, p, o) => {
        if (!simulatedBumpDone) {
          simulatedBumpDone = true;
          const externalPo = makePo('PO-EXTERNAL-003', orgId, 'External Vendor');
          const cur = await simDb.backend.load(k);
          if (cur.status === 'OK' && cur.found) {
            await realSave(
              k,
              {
                ...cur.payload,
                purchaseOrders: [...(cur.payload.purchaseOrders ?? []), externalPo],
              },
              { expectedVersion: cur.version }
            );
          }
        }
        return realSave(k, p, o);
      },
    };
    setRuntimeStateBackendForTests(bumpingBackend);

    await runVersionedStoreMutation((draft) => {
      draft.purchaseOrders = [...(draft.purchaseOrders ?? []), poB];
      return { nextState: draft, result: 'OK' };
    });
    const afterRetryIds = new Set((simDb.getState()?.purchaseOrders ?? []).map((p) => p.id));
    assert(afterRetryIds.has('PO-ALPHA-001'), 'PO-ALPHA-001 must survive reload-and-retry');
    assert(afterRetryIds.has('PO-BETA-002'), 'PO-BETA-002 must be re-applied cleanly');
    assert(afterRetryIds.has('PO-EXTERNAL-003'), 'PO-EXTERNAL-003 from concurrent instance must survive');
    passed += 1;
    console.log('PASS [2]: runVersionedStoreMutation reloads on conflict and preserves all 3 POs');

    // CHECK 3: In-process write serialization prevents a slower earlier save from replacing newer in-memory state
    setRuntimeStateBackendForTests(simDb.backend);
    simDb.setSaveDelayMs(50);
    const curState = getErpStoreSync();
    const versionBeforeQueue = simDb.getVersion();
    const state1: ErpDatabaseState = {
      ...curState,
      purchaseOrders: [...(curState.purchaseOrders ?? []), makePo('PO-SEQ-1', orgId, 'Seq 1')],
    };
    const state2: ErpDatabaseState = {
      ...curState,
      purchaseOrders: [
        ...(curState.purchaseOrders ?? []),
        makePo('PO-SEQ-1', orgId, 'Seq 1'),
        makePo('PO-SEQ-2', orgId, 'Seq 2'),
      ],
    };
    // Queue state1 then state2 back-to-back before state1 finishes writing
    saveErpStore(state1);
    saveErpStore(state2);
    // Immediately after queueing, in-memory cache holds the newer state2
    assert(
      getErpStoreSync().purchaseOrders.some((p) => p.id === 'PO-SEQ-2'),
      'In-memory state must immediately reflect newer PO-SEQ-2'
    );
    await flushPendingPostgresWrites();
    assert(
      getErpStoreSync().purchaseOrders.some((p) => p.id === 'PO-SEQ-2'),
      'Finished earlier save MUST NOT replace newer in-memory state with older snapshot'
    );
    assert.equal(simDb.getVersion(), versionBeforeQueue + 2, 'Both serialized writes must commit sequentially');
    assert.equal(getCurrentStoreVersion(), versionBeforeQueue + 2);
    simDb.setSaveDelayMs(0);
    passed += 1;
    console.log('PASS [3]: In-process serialized saves never roll back newer in-memory state');

    // CHECK 4: Mutating API route awaits DB commit before responding
    const app = createExpressApp();
    const listener = await listenTemp(app);
    server = listener.server;
    simDb.setSaveDelayMs(100);
    const startMs = Date.now();
    const okRes = await fetch(`${listener.baseUrl}/api/public/pricing/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Awaited Commit Tester',
        organisation: 'Test Corp',
        email: 'commit-test@example.com',
        inquiryType: 'CONTACT_SALES',
        billingCycle: 'ANNUAL',
      }),
    });
    const elapsedMs = Date.now() - startMs;
    const okJson = (await okRes.json()) as { ok?: boolean };
    assert.equal(okRes.status, 201, `Expected HTTP 201 on committed write, got ${okRes.status}`);
    assert.equal(okJson.ok, true);
    assert(elapsedMs >= 90, `Mutating API must await commit before responding (elapsed=${elapsedMs}ms)`);
    assert.equal(simDb.wasCommittedBeforeReturn(), true, 'DB commit must be finished before response');
    simDb.setSaveDelayMs(0);
    passed += 1;
    console.log(`PASS [4]: Mutating API awaited DB commit before responding (${elapsedMs}ms)`);

    // CHECK 5: Simulated DB write failure returns HTTP 503 (never fake 200) and rolls back in-memory state
    simDb.setFailMode('ERROR');
    const inqCountBeforeFail = (getErpStoreSync().pricingState?.inquiries ?? []).length;
    const failRes = await fetch(`${listener.baseUrl}/api/public/pricing/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Should Fail Write',
        organisation: 'Fail Corp',
        email: 'fail-write@example.com',
        inquiryType: 'CONTACT_SALES',
        billingCycle: 'ANNUAL',
      }),
    });
    const failJson = (await failRes.json()) as { ok?: boolean; success?: boolean; code?: string; error?: unknown };
    assert.equal(failRes.status, 503, `Expected HTTP 503 on DB write failure, got ${failRes.status}`);
    assert.equal(failJson.ok, false);
    assert.equal(failJson.success, false);
    assert.equal(failJson.code, 'DB_WRITE_FAILED');
    assert.equal(
      (getErpStoreSync().pricingState?.inquiries ?? []).length,
      inqCountBeforeFail,
      'Failed write must roll back in-memory cache so phantom record does not survive'
    );
    passed += 1;
    console.log('PASS [5]: Simulated DB failure returned HTTP 503 and rolled back in-memory cache');

    // CHECK 6: Simulated stale version conflict returns HTTP 409 and rolls back in-memory state
    simDb.setFailMode('CONFLICT');
    const conflictRes = await fetch(`${listener.baseUrl}/api/public/pricing/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Conflict Tester',
        organisation: 'Conflict Corp',
        email: 'conflict-test@example.com',
        inquiryType: 'CONTACT_SALES',
        billingCycle: 'ANNUAL',
      }),
    });
    const conflictJson = (await conflictRes.json()) as { ok?: boolean; code?: string };
    assert.equal(conflictRes.status, 409, `Expected HTTP 409 on version conflict, got ${conflictRes.status}`);
    assert.equal(conflictJson.ok, false);
    assert.equal(conflictJson.code, 'STALE_VERSION_CONFLICT');
    assert.equal(
      (getErpStoreSync().pricingState?.inquiries ?? []).length,
      inqCountBeforeFail,
      'Conflicted write must roll back in-memory cache'
    );
    simDb.setFailMode('NONE');
    passed += 1;
    console.log('PASS [6]: Simulated version conflict returned HTTP 409 and rolled back in-memory cache');

    // CHECK 7: Test persistence hook is strictly blocked in production mode
    process.env.APP_ENV = 'production';
    clearEnvCache();
    assert.throws(
      () => setRuntimeStateBackendForTests(simDb.backend),
      /forbidden in production/i,
      'Test persistence override must be forbidden in production'
    );
    passed += 1;
    console.log('PASS [7]: Test backend override strictly rejected in production mode');

    console.log(`ALL ${passed}/7 DATA-LOSS PROTECTION CHECKS PASSED.`);
  } finally {
    process.env.APP_ENV = 'test';
    clearEnvCache();
    setRuntimeStateBackendForTests(null);
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    process.env = prevEnv;
    clearEnvCache();
    resetStoreCacheForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
