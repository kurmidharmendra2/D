import assert from 'node:assert/strict';
import http from 'node:http';
import { createExpressApp } from './app.ts';
import { sanitizeDocxHtml } from './erpRoutes.ts';
import { buildPrivilegesForRole, createDemoSeedData } from '../src/data/erpDemoSeed.ts';
import type { ErpUser, WarehouseStockBatch } from '../src/types/erp.ts';
import { BadRequestError, executeServerErpMutation } from './erpMutations.ts';

function makeOperator(orgId: string): ErpUser {
  return {
    id: 'usr-p2-op',
    name: 'Part2 Operator',
    email: 'p2op@test.invalid',
    mobile: '+919999900033',
    department: 'Warehouse',
    roleTitle: 'Warehouse Officer',
    roleTemplate: 'WAREHOUSE_OFFICER',
    organisation_id: orgId,
    status: 'ACTIVE',
    isGuest: false,
    isSuperDeveloper: false,
    privileges: {
      ...buildPrivilegesForRole('WAREHOUSE_OFFICER'),
      wm: { view: true, add: true, edit: true, delete: false, print: false, approve: false },
      qm: { view: true, add: true, edit: true, delete: false, print: false, approve: false },
      hcm: { view: true, add: true, edit: true, delete: false, print: false, approve: false },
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

  // 1. XSS sanitization check on DOCX HTML
  await run('XSS payloads (script, iframe, svg, onerror, javascript:) stripped by sanitizeDocxHtml', () => {
    const dirty =
      '<h1>SOP Title</h1><script>alert(1)</script><iframe src="https://evil.example"></iframe>' +
      '<svg onload="alert(2)"></svg><a href="javascript:alert(3)" onclick="evil()">Click</a>' +
      '<img src="x" onerror="alert(4)" /><p>Safe body</p>';
    const clean = sanitizeDocxHtml(dirty);
    assert(!/<script/i.test(clean), 'script tag must be stripped');
    assert(!/<iframe/i.test(clean), 'iframe tag must be stripped');
    assert(!/<svg/i.test(clean), 'svg tag must be stripped');
    assert(!/onerror|onclick|onload/i.test(clean), 'inline event handlers must be stripped');
    assert(!/javascript:/i.test(clean), 'javascript: URL must be stripped');
    assert(clean.includes('<h1>SOP Title</h1>'), 'Safe heading preserved');
    assert(clean.includes('<p>Safe body</p>'), 'Safe paragraph preserved');
  });

  // 2. Quarantined & rejected material cannot be dispensed through standard workflow
  await run('Quarantined (QUALITY_HOLD) and REJECTED batches blocked from dispensing for non-admin', () => {
    const db0 = createDemoSeedData();
    const orgId = db0.organisations[0].organisation_id;
    const op = makeOperator(orgId);
    const holdBatch: WarehouseStockBatch = {
      id: 'stk-p2-hold',
      organisation_id: orgId,
      batchNumber: 'B-P2-HOLD',
      materialCode: 'RM-P2-01',
      materialName: 'Quarantined Material',
      materialType: 'RM',
      storeType: 'QUARANTINE',
      binLocation: 'Q-01',
      rackZone: 'QUARANTINE',
      qty: 100,
      uom: 'kg',
      reorderLevel: 10,
      unitCost: 50,
      receivedDate: '2026-01-15',
      mfgDate: '2025-12-01',
      expiryDate: '2028-01-15',
      qcStatus: 'QUALITY_HOLD',
    };
    const rejBatch: WarehouseStockBatch = {
      ...holdBatch,
      id: 'stk-p2-rej',
      batchNumber: 'B-P2-REJ',
      storeType: 'REJECTED_STORE',
      qcStatus: 'REJECTED',
    };
    const db1 = { ...db0, stockBatches: [holdBatch, rejBatch, ...db0.stockBatches] };

    for (const target of [holdBatch, rejBatch]) {
      assert.throws(
        () =>
          executeServerErpMutation({
            db: db1,
            user: op,
            orgId,
            actionName: 'dispenseMaterial',
            payload: { batchId: target.id, qtyIssued: 5, orderRef: 'PO-TEST-01' },
          }),
        BadRequestError
      );
    }
  });

  // 3. HTTP security checks: headers, no secret leak on /api/health, unauth 401, SQLi resilience, rate limiting
  const app = createExpressApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    await run('/api/health returns security headers and leaks no secrets', async () => {
      const resp = await fetch(`${base}/api/health`);
      assert.equal(resp.status, 200);
      assert.equal(resp.headers.get('x-content-type-options'), 'nosniff');
      assert(String(resp.headers.get('cache-control') || '').includes('no-store'));
      assert.equal(resp.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      const text = await resp.text();
      assert(!text.includes('SESSION_SECRET'), 'No secret key names/values leaked');
      assert(!text.includes('BACKUP_ENCRYPTION_KEY'), 'No backup key leaked');
      assert(!/postgres(ql)?:\/\/[^@]+:[^@]+@/i.test(text), 'No DB credentials leaked');
    });

    await run('Unauthenticated access to protected ERP/VIVA/Admin endpoints returns 401', async () => {
      for (const p of ['/api/erp/workspace', '/api/erp/users', '/api/erp/me', '/api/viva/bootstrap']) {
        const resp = await fetch(`${base}${p}`);
        assert.equal(resp.status, 401, `Expected 401 on ${p}, got ${resp.status}`);
      }
    });

    await run('SQL injection payload in login returns safe 400/401/404/503 JSON without 500 or stack trace', async () => {
      const resp = await fetch(`${base}/api/auth/login-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: "admin' OR '1'='1' --",
          password: "' OR '1'='1",
          organisationId: 'ORG-DEMO',
        }),
      });
      assert.notEqual(resp.status, 500, 'SQLi payload must not trigger unhandled 500');
      const text = await resp.text();
      assert(!/at\s+\w+\s+\(/.test(text), 'Must not leak stack traces');
    });

    await run('Unmatched /api route returns JSON 404 (not SPA HTML fallback)', async () => {
      const resp = await fetch(`${base}/api/nonexistent-endpoint-check`);
      assert.equal(resp.status, 404);
      assert(String(resp.headers.get('content-type') || '').includes('application/json'));
      const json = (await resp.json()) as { ok: boolean; code?: string };
      assert.equal(json.ok, false);
      assert.equal(json.code, 'NOT_FOUND');
    });

    await run('Login rate limiter returns HTTP 429 after burst exceeds threshold', async () => {
      let saw429 = false;
      for (let i = 0; i < 20; i++) {
        const resp = await fetch(`${base}/api/auth/login-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: 'ratelimit-test@invalid', password: 'wrong' }),
        });
        if (resp.status === 429) {
          saw429 = true;
          break;
        }
      }
      assert.equal(saw429, true, 'Expected rate limiter to trigger HTTP 429');
    });
  } finally {
    server.close();
  }

  console.log(`\nALL ${passed} PART 2 SECURITY & INTEGRATION TESTS PASSED`);
}

main().catch((err) => {
  console.error('PART 2 SECURITY & INTEGRATION TEST FAILED:', err);
  process.exit(1);
});
