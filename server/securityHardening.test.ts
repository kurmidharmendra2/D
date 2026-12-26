import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { clearEnvCache, loadAndValidateEnv } from './envConfig.ts';
import * as erpStore from './erpStore.ts';
import { createDistributedRateLimiter } from './rateLimiter.ts';
import { createFormalSignatureProof, verifyFormalSignature } from './esignService.ts';
import {
  createEncryptedTenantBackup,
  restoreTenantFromBackup,
  verifyTenantBackup,
} from './backupService.ts';
import { toNumeric18_4 } from './pgAdapter.ts';
import type { ErpDatabaseState } from '../src/types/erp.ts';

function withTempEnv(overrides: Record<string, string | undefined>, fn: () => void): void {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = process.env[key];
    const next = overrides[key];
    if (next === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = next;
    }
  }
  clearEnvCache();
  try {
    fn();
  } finally {
    for (const key of Object.keys(overrides)) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }
    clearEnvCache();
  }
}

async function run(): Promise<void> {
  let passed = 0;

  // 1. Strict production startup config ALWAYS fails closed when SESSION_SECRET, BACKUP_ENCRYPTION_KEY, or DATABASE_URL are missing
  withTempEnv(
    {
      APP_ENV: 'production',
      NODE_ENV: 'production',
      STRICT_PRODUCTION_SECRETS: 'true',
      SESSION_SECRET: undefined,
      BACKUP_ENCRYPTION_KEY: undefined,
      DATABASE_URL: undefined,
    },
    () => {
      assert.throws(
        () => loadAndValidateEnv(),
        /SESSION_SECRET|BACKUP_ENCRYPTION_KEY|DATABASE_URL/,
        'Strict production config must fail closed when critical secrets/DB URL are missing'
      );
    }
  );
  // Managed Cloud Run deployment without STRICT_PRODUCTION_SECRETS boots cleanly with warnings & normalizes E.164 mobile
  withTempEnv(
    {
      APP_ENV: 'production',
      NODE_ENV: 'production',
      STRICT_PRODUCTION_SECRETS: undefined,
      SESSION_SECRET: undefined,
      BACKUP_ENCRYPTION_KEY: undefined,
      DATABASE_URL: undefined,
      SUPER_DEV_MOBILE: '9876543210',
    },
    () => {
      const cfg = loadAndValidateEnv();
      assert.equal(cfg.superDevMobile, '+919876543210', '10-digit mobile must normalize to E.164');
      assert.equal(cfg.secretsMode, 'EPHEMERAL_FALLBACK');
    }
  );
  passed += 1;

  // 2. Predictable date-based root password is completely removed from exports and source
  const storeRecord = erpStore as Record<string, unknown>;
  assert.equal('isValidDailyRootPassword' in storeRecord, false, 'isValidDailyRootPassword must not be exported');
  assert.equal('getCurrentDailyRootPassword' in storeRecord, false, 'getCurrentDailyRootPassword must not be exported');
  const storeSource = fs.readFileSync(path.resolve(process.cwd(), 'server', 'erpStore.ts'), 'utf8');
  assert.equal(storeSource.includes('isValidDailyRootPassword'), false, 'No reference to isValidDailyRootPassword allowed');
  assert.equal(storeSource.includes('getCurrentDailyRootPassword'), false, 'No reference to getCurrentDailyRootPassword allowed');
  passed += 1;

  // 3. Session signing, key rotation verification (SESSION_PREVIOUS_SECRETS), tamper rejection & revocation
  const oldSecret = 'old-rotation-secret-0123456789abcdef0123456789';
  const newSecret = 'new-active-secret-fedcba9876543210fedcba987654';
  let oldToken = '';
  withTempEnv(
    {
      APP_ENV: 'test',
      NODE_ENV: 'test',
      SESSION_SECRET: oldSecret,
      SESSION_KEY_VERSION: 'v1',
      SESSION_PREVIOUS_SECRETS: '',
    },
    () => {
      oldToken = erpStore.signSessionToken({ uid: 'usr-test-1', orgId: 'ORG-ALPHA' });
      const verified = erpStore.verifySessionToken(oldToken);
      assert.ok(verified && verified.uid === 'usr-test-1' && verified.orgId === 'ORG-ALPHA');
      assert.ok(verified.sid, 'Signed session token must include session ID (sid) for revocation');
    }
  );

  // Verify old token still passes during rotation window, fails without previous secret, and fails when tampered
  withTempEnv(
    {
      APP_ENV: 'test',
      NODE_ENV: 'test',
      SESSION_SECRET: newSecret,
      SESSION_KEY_VERSION: 'v2',
      SESSION_PREVIOUS_SECRETS: oldSecret,
    },
    () => {
      const rotated = erpStore.verifySessionToken(oldToken);
      assert.ok(rotated && rotated.uid === 'usr-test-1', 'Previous secret must verify tokens during key rotation');
      const tampered = `${oldToken.slice(0, -1)}${oldToken.endsWith('A') ? 'B' : 'A'}`;
      assert.equal(erpStore.verifySessionToken(tampered), null, 'Tampered token must be rejected');
    }
  );

  withTempEnv(
    {
      APP_ENV: 'test',
      NODE_ENV: 'test',
      SESSION_SECRET: newSecret,
      SESSION_KEY_VERSION: 'v2',
      SESSION_PREVIOUS_SECRETS: '',
    },
    () => {
      assert.equal(erpStore.verifySessionToken(oldToken), null, 'Old token must fail once previous secret is retired');
    }
  );
  passed += 1;

  // 4. Atomic login lock serializes concurrent attempts (no parallel bypass)
  const order: string[] = [];
  await Promise.all([
    erpStore.withLoginLock('usr-race-test', async () => {
      order.push('start-1');
      await new Promise((r) => setTimeout(r, 25));
      order.push('end-1');
    }),
    erpStore.withLoginLock('usr-race-test', async () => {
      order.push('start-2');
      await new Promise((r) => setTimeout(r, 10));
      order.push('end-2');
    }),
  ]);
  assert.deepEqual(order, ['start-1', 'end-1', 'start-2', 'end-2'], 'withLoginLock must serialize concurrent login calls');
  passed += 1;

  // 5. Rate limiter enforces maxRequests and returns HTTP 429
  const limiter = createDistributedRateLimiter({
    name: `sec-test-${Date.now()}`,
    maxRequests: 2,
    windowMs: 60_000,
  });
  const callLimiter = (ip: string): Promise<{ status: number; nextCalled: boolean }> =>
    new Promise((resolve) => {
      let status = 200;
      const req = { ip, socket: { remoteAddress: ip }, headers: {} } as unknown as Request;
      const res = {
        setHeader: () => undefined,
        status: (code: number) => {
          status = code;
          return res;
        },
        json: () => resolve({ status, nextCalled: false }),
      } as unknown as Response;
      limiter(req, res, () => resolve({ status: 200, nextCalled: true }));
    });
  assert.equal((await callLimiter('198.51.100.10')).nextCalled, true);
  assert.equal((await callLimiter('198.51.100.10')).nextCalled, true);
  const third = await callLimiter('198.51.100.10');
  assert.equal(third.nextCalled, false);
  assert.equal(third.status, 429, 'Rate limiter must reject requests over threshold with 429');
  assert.equal((await callLimiter('198.51.100.20')).nextCalled, true, 'Distinct IP must have independent quota');
  passed += 1;

  // 6. Formal E-Sign proof binds to canonical SHA-256 document hash and invalidates on 1-field mutation
  const originalDoc = { poNumber: 'PO-2026-001', vendor: 'Apex API', amount: '12500.0000', status: 'PENDING' };
  const proof = createFormalSignatureProof({
    organisationId: 'ORG-ALPHA',
    userId: 'usr-qa-1',
    userName: 'QA Manager',
    userRole: 'QA Head',
    recordId: 'po-1',
    recordRef: 'PO-2026-001',
    moduleKey: 'procurement',
    documentVersion: '1.0',
    meaning: 'APPROVED',
    documentSnapshot: originalDoc,
    mfaVerified: true,
  });
  const validCheck = verifyFormalSignature(proof, originalDoc);
  assert.equal(validCheck.valid, true);
  assert.equal(validCheck.documentIntegrityIntact, true);
  assert.equal(validCheck.signatureDigestValid, true);

  const tamperedDoc = { ...originalDoc, amount: '12500.0001' };
  const tamperedCheck = verifyFormalSignature(proof, tamperedDoc);
  assert.equal(tamperedCheck.valid, false, 'Signature must fail when signed document content changes');
  assert.equal(tamperedCheck.documentIntegrityIntact, false);
  passed += 1;

  // 7. Encrypted Tenant Backup: AES-256-GCM round-trip, tamper rejection & strict tenant isolation
  const backupsDir = path.resolve(process.cwd(), 'server', 'data', 'backups');
  const indexPath = path.join(backupsDir, 'backup-index.json');
  const hadIndex = fs.existsSync(indexPath);
  const savedIndex = hadIndex ? fs.readFileSync(indexPath, 'utf8') : '';
  const createdFiles: string[] = [];

  try {
    const orgA = 'ORG-TEST-A';
    const orgB = 'ORG-TEST-B';
    const mockDb = {
      organisations: [
        { organisation_id: orgA, name: 'Org A' },
        { organisation_id: orgB, name: 'Org B' },
      ],
      vendors: [
        { id: 'v-a1', organisation_id: orgA, name: 'Alpha Supplier Original' },
        { id: 'v-b1', organisation_id: orgB, name: 'Beta Supplier Untouched' },
      ],
    } as unknown as ErpDatabaseState;

    const backupA = createEncryptedTenantBackup(mockDb, orgA, 'sec-test');
    createdFiles.push(path.join(backupsDir, backupA.fileName));
    assert.equal(backupA.encrypted, true);
    assert.equal(backupA.algorithm, 'aes-256-gcm');
    assert.equal(verifyTenantBackup(backupA.backupId).valid, true);

    // Confirm file on disk is actually encrypted (no plaintext vendor name leaked)
    const rawEnvelope = fs.readFileSync(path.join(backupsDir, backupA.fileName), 'utf8');
    assert.equal(rawEnvelope.includes('Alpha Supplier Original'), false, 'Backup file must not contain plaintext data');
    assert.equal(rawEnvelope.includes('Beta Supplier Untouched'), false, 'Tenant backup must not contain other tenant data');

    // Mutate state of Org A and Org B, then restore Org A only
    const mutatedDb = {
      organisations: mockDb.organisations,
      vendors: [
        { id: 'v-a1', organisation_id: orgA, name: 'Alpha Supplier CORRUPTED' },
        { id: 'v-b1', organisation_id: orgB, name: 'Beta Supplier LIVE UPDATE' },
      ],
    } as unknown as ErpDatabaseState;

    // Cross-tenant restore must throw
    assert.throws(
      () => restoreTenantFromBackup(mutatedDb, backupA.backupId, orgB, 'sec-test'),
      /Tenant mismatch/,
      'Cross-tenant backup restore must be blocked'
    );

    const restored = restoreTenantFromBackup(mutatedDb, backupA.backupId, orgA, 'sec-test');
    createdFiles.push(path.join(backupsDir, restored.preRestoreBackup.fileName));
    const vendorsAfter = restored.nextDb.vendors as unknown as Array<{ id: string; organisation_id: string; name: string }>;
    assert.equal(vendorsAfter.find((v) => v.id === 'v-a1')?.name, 'Alpha Supplier Original');
    assert.equal(
      vendorsAfter.find((v) => v.id === 'v-b1')?.name,
      'Beta Supplier LIVE UPDATE',
      'Restoring Org A must never overwrite Org B'
    );

    // Corrupt ciphertext and confirm verifyTenantBackup fails loudly
    const bkpPath = path.join(backupsDir, backupA.fileName);
    const parsedEnv = JSON.parse(fs.readFileSync(bkpPath, 'utf8')) as { data: string };
    const flipped = `${parsedEnv.data.slice(0, -2)}${parsedEnv.data.endsWith('00') ? 'ff' : '00'}`;
    fs.writeFileSync(bkpPath, JSON.stringify({ ...parsedEnv, data: flipped }), 'utf8');
    assert.equal(verifyTenantBackup(backupA.backupId).valid, false, 'Tampered encrypted backup must fail verification');
  } finally {
    for (const file of createdFiles) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
    if (hadIndex) {
      fs.writeFileSync(indexPath, savedIndex, 'utf8');
    } else if (fs.existsSync(indexPath)) {
      fs.unlinkSync(indexPath);
    }
  }
  passed += 1;

  // 8. Decimal-safe NUMERIC(18,4) helper eliminates floating-point drift & rejects invalid/overflow values
  assert.equal(toNumeric18_4(0.1 + 0.2, 'amount'), '0.3000');
  assert.equal(toNumeric18_4('12345.67895', 'rate'), '12345.6790');
  assert.throws(() => toNumeric18_4(Number.NaN, 'qty'));
  assert.throws(() => toNumeric18_4('999999999999999.0000', 'overflow'));
  passed += 1;

  console.log(`securityHardening.test.ts: ${passed}/8 checks PASSED`);
}

run().catch((err) => {
  console.error('securityHardening.test.ts FAILED:', err);
  process.exit(1);
});
