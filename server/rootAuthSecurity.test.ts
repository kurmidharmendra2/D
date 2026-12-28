import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import http from 'node:http';
import {
  buildOtpAuthUri,
  computeTotpCode,
  consumeRecoveryCode,
  createRootRecoveryToken,
  decryptMfaSecret,
  decryptMfaSecretWithMeta,
  encryptMfaSecret,
  ensureRootSecurityState,
  findSingleRootAccount,
  generateRecoveryCodes,
  generateTotpSecret,
  issueEmergencyAccessCode,
  migrateMfaSecretToCurrentKey,
  pushPasswordHistory,
  signMfaChallengeToken,
  validateRecoveryHint,
  validateRootStrongPassword,
  verifyEmergencyAccessCode,
  verifyMfaChallengeToken,
  verifyRootRecoveryToken,
  verifyTotpCode,
} from './rootAuthService.ts';
import { clearEnvCache, loadAndValidateEnv } from './envConfig.ts';
import { createDemoSeedData } from '../src/data/erpDemoSeed.ts';
import { buildPrivilegesForRole } from '../src/data/erpDemoSeed.ts';
import {
  getErpStoreSync,
  hashSecret,
  initializeErpStore,
  isSuperSuperAdmin,
  resetStoreCacheForTests,
  saveErpStore,
  signSessionToken,
} from './erpStore.ts';
import { installJsonResponseNormalizer } from './apiResponse.ts';
import { executeServerErpMutation } from './erpMutations.ts';
import { createErpRouter } from './erpRoutes.ts';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`PASS [${passed}]: ${name}`);
}

async function startTempServer() {
  const app = express();
  app.use(express.json());
  installJsonResponseNormalizer(app);
  app.use('/api', createErpRouter());
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl };
}

async function postJson(url: string, body: Record<string, unknown>, token?: string) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return { status: res.status, headers: res.headers, data };
}

async function getJson(url: string, token?: string) {
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function main() {
  // Snapshot live store hash before tests to guarantee zero leakage into live data
  const liveStorePath = path.resolve(process.cwd(), 'server', 'data', 'erp-store.json');
  const liveHashBefore = fs.existsSync(liveStorePath)
    ? crypto.createHash('sha256').update(fs.readFileSync(liveStorePath)).digest('hex')
    : null;

  // Isolate temp store directory so real workspace data is never mutated
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dharmendra-root-auth-test-'));
  const keyV1 = crypto.randomBytes(32).toString('hex');
  const keyV2 = crypto.randomBytes(32).toString('hex');
  const wrongKey = crypto.randomBytes(32).toString('hex');
  process.env.ERP_DATA_DIR = tmpDir;
  process.env.APP_ENV = 'development';
  process.env.SESSION_SECRET = keyV1;
  process.env.SESSION_KEY_VERSION = 'v1';
  delete process.env.SESSION_PREVIOUS_SECRETS;
  process.env.BACKUP_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
  delete process.env.SUPER_DEV_EMAIL;
  delete process.env.SUPER_DEV_BOOTSTRAP_PASSWORD;
  delete process.env.SUPER_DEV_INITIAL_PASSWORD;
  clearEnvCache();
  resetStoreCacheForTests();

  // Prepare clean store with no root account yet
  const freshDb = await initializeErpStore();
  saveErpStore({
    ...freshDb,
    users: freshDb.users.filter((u) => !u.isSuperDeveloper),
    rootSecurityState: undefined,
    rootSecurityEvents: [],
  });

  const { server, baseUrl } = await startTempServer();

  try {
    const rootEmail = 'owner.security.test@example.com';
    const initialStrongPwd = 'S3cure!Root#2026Alpha';
    const rotatedStrongPwd = 'R0tated!Root#2027Bravo';
    const thirdStrongPwd = 'Th1rd!Root#2028Charlie';

    // 1. Provisioning & no duplicate root account
    await test('1. First-run bootstrap provisions single root account and locks permanently', async () => {
      const statusBefore = await getJson(`${baseUrl}/api/root-auth/status`);
      assert.equal(statusBefore.data.bootstrapRequired, true);
      const claim1 = await postJson(`${baseUrl}/api/root-auth/bootstrap-claim`, {
        name: 'Primary Owner',
        email: rootEmail,
        mobile: '+919876543210',
        password: initialStrongPwd,
      });
      assert.equal(claim1.status, 201);
      assert.equal(claim1.data.ok, true);

      const claim2 = await postJson(`${baseUrl}/api/root-auth/bootstrap-claim`, {
        name: 'Duplicate Attempt',
        email: 'attacker@example.com',
        password: 'Another!Strong#Password9',
      });
      assert.equal(claim2.status, 403);
    });

    // 2. Existing root account detection (never duplicates)
    await test('2. Single root account detected cleanly without duplicates', () => {
      const db = getErpStoreSync();
      const roots = db.users.filter((u) => u.isSuperDeveloper || u.roleTemplate === 'SUPER_SUPER_DEVELOPER');
      assert.equal(roots.length, 1);
      assert.equal(findSingleRootAccount(db)?.id, roots[0].id);
    });

    // 3. Mandatory first-login password change flag works on bootstrap root
    await test('3. Strong password policy rejects weak passwords & common patterns', () => {
      assert.equal(validateRootStrongPassword('short1!A').ok, false);
      assert.equal(validateRootStrongPassword('alllowercase123!').ok, false);
      assert.equal(validateRootStrongPassword('Dharmendra!2026').ok, false);
      assert.equal(validateRootStrongPassword(initialStrongPwd).ok, true);
    });

    // 4. Wrong password + 3-attempt lockout
    await test('4. Wrong root password tracks attempts and locks account on 3rd failure', async () => {
      const r1 = await postJson(`${baseUrl}/api/root-auth/login`, {
        identifier: rootEmail,
        password: 'WrongPassword!123',
      });
      assert.equal(r1.status, 401);
      const r2 = await postJson(`${baseUrl}/api/root-auth/login`, {
        identifier: rootEmail,
        password: 'WrongPassword!456',
      });
      assert.equal(r2.status, 401);
      const r3 = await postJson(`${baseUrl}/api/root-auth/login`, {
        identifier: rootEmail,
        password: 'WrongPassword!789',
      });
      assert.equal(r3.status, 423);
      assert.equal(r3.data.code, 'ACCOUNT_LOCKED');

      // Unlock for subsequent tests directly via server store helper
      const db = getErpStoreSync();
      saveErpStore({
        ...db,
        users: db.users.map((u) => (u.isSuperDeveloper ? { ...u, failedLoginAttempts: 0, lockedUntil: null } : u)),
      });
    });

    // Sign in before MFA enrollment
    const firstLogin = await postJson(`${baseUrl}/api/root-auth/login`, {
      identifier: rootEmail,
      password: initialStrongPwd,
    });
    assert.equal(firstLogin.status, 200);
    assert.equal(firstLogin.data.ok, true);
    const rootToken = firstLogin.data.token as string;
    assert.ok(rootToken);

    // 5. MFA enrollment + TOTP verification + replay protection
    let totpSecret = '';
    let backupCodes: string[] = [];
    await test('5. TOTP MFA enrollment, AES-256-GCM encryption, verify & replay block', async () => {
      const enroll = await postJson(`${baseUrl}/api/root-auth/mfa/enroll`, { currentPassword: initialStrongPwd }, rootToken);
      assert.equal(enroll.status, 200);
      totpSecret = enroll.data.manualKey;
      assert.ok(totpSecret.length >= 16);
      assert.ok(String(enroll.data.otpauthUri).startsWith('otpauth://totp/'));

      const encrypted = encryptMfaSecret(totpSecret);
      assert.notEqual(encrypted, totpSecret);
      assert.equal(decryptMfaSecret(encrypted), totpSecret);

      const codeNow = computeTotpCode(totpSecret);
      const confirm = await postJson(`${baseUrl}/api/root-auth/mfa/confirm`, { code: codeNow }, rootToken);
      assert.equal(confirm.status, 200);
      backupCodes = confirm.data.recoveryCodes;
      assert.equal(backupCodes.length, 10);

      // Verify login-password now blocks direct session issuance when MFA is enabled
      const step1 = await postJson(`${baseUrl}/api/auth/login-password`, {
        organisationId: '',
        identifier: rootEmail,
        password: initialStrongPwd,
        isRootPortal: true,
      });
      assert.equal(step1.status, 200);
      assert.equal(step1.data.requiresMfa, true);
      assert.equal(step1.data.token, undefined);
      assert.equal(step1.headers.get('set-cookie'), null);

      // Same TOTP step used in confirm must be rejected as replay!
      const replay = await postJson(`${baseUrl}/api/root-auth/verify-mfa`, {
        mfaChallengeToken: step1.data.mfaChallengeToken,
        code: codeNow,
      });
      assert.equal(replay.status, 401);
      const replayErr = replay.data.error as { code?: string; message?: string; errorId?: string };
      assert.equal(typeof replayErr, 'object');
      assert.ok(replayErr.errorId);
      assert.match(String(replayErr.message ?? ''), /already used/i);
    });

    // 6. Backup recovery code works once and cannot be reused
    await test('6. Backup recovery code verifies once and rejects reuse', async () => {
      const step1 = await postJson(`${baseUrl}/api/root-auth/login`, {
        identifier: rootEmail,
        password: initialStrongPwd,
      });
      assert.equal(step1.data.requiresMfa, true);
      const chal = step1.data.mfaChallengeToken as string;

      const useOnce = await postJson(`${baseUrl}/api/root-auth/verify-mfa`, {
        mfaChallengeToken: chal,
        code: backupCodes[0],
      });
      assert.equal(useOnce.status, 200);
      assert.equal(useOnce.data.usedRecoveryCode, true);

      // Reuse same challenge fails
      const reuseChal = await postJson(`${baseUrl}/api/root-auth/verify-mfa`, {
        mfaChallengeToken: chal,
        code: backupCodes[1],
      });
      assert.equal(reuseChal.status, 401);

      // Reuse same backup code with fresh challenge fails
      const step2 = await postJson(`${baseUrl}/api/root-auth/login`, {
        identifier: rootEmail,
        password: initialStrongPwd,
      });
      const reuseCode = await postJson(`${baseUrl}/api/root-auth/verify-mfa`, {
        mfaChallengeToken: step2.data.mfaChallengeToken,
        code: backupCodes[0],
      });
      assert.equal(reuseCode.status, 401);
    });

    // 7. Failed OTP / TOTP unit check & attempt limit
    await test('7. Recovery token rejects invalid OTP and locks after 5 attempts', () => {
      const { plainOtp, tokenRecord } = createRootRecoveryToken({ channel: 'EMAIL' });
      let tokens = [tokenRecord];
      for (let i = 0; i < 5; i++) {
        const res = verifyRootRecoveryToken(tokens, '000000');
        if (plainOtp === '000000') continue;
        assert.equal(res.valid, false);
        tokens = res.updatedTokens;
      }
      const afterLimit = verifyRootRecoveryToken(tokens, plainOtp);
      assert.equal(afterLimit.valid, false);
      assert.match(String(afterLimit.reason), /maximum/i);
    });

    // 8. Non-enumerating forgot-password initiation
    await test('8. Recovery initiation returns identical non-enumerating response for unknown contact', async () => {
      const unknown = await postJson(`${baseUrl}/api/root-auth/recovery/initiate`, {
        identifier: 'nobody.nonexistent@example.com',
      });
      const known = await postJson(`${baseUrl}/api/root-auth/recovery/initiate`, {
        identifier: rootEmail,
      });
      assert.equal(unknown.status, 200);
      assert.equal(known.status, 200);
      assert.equal(unknown.data.message, known.data.message);
    });

    // 9. Expired recovery token rejected
    await test('9. Expired recovery token is rejected', () => {
      const { plainOtp, tokenRecord } = createRootRecoveryToken({ channel: 'EMAIL' });
      const expired = { ...tokenRecord, expiresAt: new Date(Date.now() - 1000).toISOString() };
      const res = verifyRootRecoveryToken([expired], plainOtp);
      assert.equal(res.valid, false);
      assert.match(String(res.reason), /expired/i);
    });

    // 10. Single-use recovery token rejected on second use
    await test('10. Recovery token is single-use', () => {
      const { plainOtp, tokenRecord } = createRootRecoveryToken({ channel: 'EMAIL' });
      const first = verifyRootRecoveryToken([tokenRecord], plainOtp);
      assert.equal(first.valid, true);
      const second = verifyRootRecoveryToken(first.updatedTokens, plainOtp);
      assert.equal(second.valid, false);
    });

    // 11. Hint sanitizer blocks secrets
    await test('11. Recovery hint blocks passwords, OTPs, and secrets', () => {
      assert.equal(validateRecoveryHint('My favorite childhood city').ok, true);
      assert.equal(validateRecoveryHint('OTP is 123456').ok, false);
      assert.equal(validateRecoveryHint('password: MyValue', 'MyValue').ok, false);
      assert.equal(validateRecoveryHint('Contains secret=xyz').ok, false);
    });

    // 12. Strong password change + last-5 history enforcement + session revocation
    await test('12. Password change enforces last-5 history and revokes other active sessions', async () => {
      // Create a second active session using backup code 2
      const s2Step1 = await postJson(`${baseUrl}/api/root-auth/login`, {
        identifier: rootEmail,
        password: initialStrongPwd,
      });
      const s2 = await postJson(`${baseUrl}/api/root-auth/verify-mfa`, {
        mfaChallengeToken: s2Step1.data.mfaChallengeToken,
        code: backupCodes[1],
      });
      const secondToken = s2.data.token as string;
      assert.ok(secondToken);

      // Rotate password on rootToken
      const changeOk = await postJson(
        `${baseUrl}/api/root-auth/change-password`,
        { currentPassword: initialStrongPwd, newPassword: rotatedStrongPwd },
        rootToken
      );
      assert.equal(changeOk.status, 200);

      // Second session must now be revoked!
      const revokedCheck = await getJson(`${baseUrl}/api/root-auth/profile`, secondToken);
      assert.equal(revokedCheck.status, 401);

      // Reusing initialStrongPwd must fail (history check)
      const reuseOld = await postJson(
        `${baseUrl}/api/root-auth/change-password`,
        { currentPassword: rotatedStrongPwd, newPassword: initialStrongPwd },
        rootToken
      );
      assert.equal(reuseOld.status, 400);
      const reuseErr = reuseOld.data.error as { code?: string; message?: string; errorId?: string };
      assert.equal(typeof reuseErr, 'object');
      assert.ok(reuseErr.errorId);
      assert.match(String(reuseErr.message ?? ''), /last 5/i);

      // Rotating to a fresh strong password works
      const change2 = await postJson(
        `${baseUrl}/api/root-auth/change-password`,
        { currentPassword: rotatedStrongPwd, newPassword: thirdStrongPwd },
        rootToken
      );
      assert.equal(change2.status, 200);
    });

    // 13. Unauthorized & unauthenticated API rejection
    await test('13. Unauthenticated access to root profile & security controls rejected with 401', async () => {
      const noAuth = await getJson(`${baseUrl}/api/root-auth/profile`);
      assert.equal(noAuth.status, 401);
      const badChallenge = verifyMfaChallengeToken('forged.token');
      assert.equal(badChallenge, null);
    });

    // 14. Role escalation prevention (non-root employee blocked from /api/root-auth/profile with 403)
    await test('14. Standard employee / Super Admin cannot access SUPER_SUPER_DEVELOPER security routes', async () => {
      const db = getErpStoreSync();
      const empPwd = 'Emp!2345';
      const empUser = {
        id: 'usr-emp-sec-test',
        organisation_id: db.organisations[0].organisation_id,
        name: 'Regular Super Admin',
        email: 'tenant.admin@example.com',
        mobile: '',
        department: 'Administration',
        roleTitle: 'Super Admin',
        roleTemplate: 'SUPER_ADMIN' as const,
        status: 'ACTIVE' as const,
        isSuperAdmin: true,
        isSuperDeveloper: false,
        passwordHash: hashSecret(empPwd),
        mustChangePassword: false,
        passwordLastChangedAt: new Date().toISOString(),
        privileges: buildPrivilegesForRole('SUPER_ADMIN'),
        createdAt: new Date().toISOString(),
      };
      saveErpStore({ ...db, users: [...db.users, empUser] });

      const empLogin = await postJson(`${baseUrl}/api/auth/login-password`, {
        organisationId: empUser.organisation_id,
        identifier: empUser.email,
        password: empPwd,
      });
      assert.equal(empLogin.status, 200);
      const empProfileRes = await getJson(`${baseUrl}/api/root-auth/profile`, empLogin.data.token);
      assert.equal(empProfileRes.status, 403);
      assert.equal(isSuperSuperAdmin(empUser), false);
    });

    // 15. Emergency 15-min code single-use & expiry check
    await test('15. Emergency access code works once and rejects reuse or expiry', () => {
      const issued = issueEmergencyAccessCode();
      const state = {
        ...ensureRootSecurityState(createDemoSeedData()),
        emergencyCodeHash: issued.hash,
        emergencyCodeExpiresAt: issued.expiresAt,
      };
      assert.equal(verifyEmergencyAccessCode(state, issued.plainCode), true);
      assert.equal(verifyEmergencyAccessCode({ ...state, emergencyCodeUsedAt: new Date().toISOString() }, issued.plainCode), false);
      assert.equal(verifyEmergencyAccessCode({ ...state, emergencyCodeExpiresAt: new Date(Date.now() - 1000).toISOString() }, issued.plainCode), false);
    });

    // 16. Append-only lock on rootSecurityEvents prevents deletion even by root
    await test('16. rootSecurityEvents is append-only and blocks superAdminOverrideDelete', () => {
      const db = getErpStoreSync();
      const root = findSingleRootAccount(db)!;
      const evtId = 'rse-lock-test';
      const seededDb = {
        ...db,
        rootSecurityEvents: [
          {
            id: evtId,
            userId: root.id,
            organisation_id: root.organisation_id,
            eventType: 'TEST',
            outcome: 'SUCCESS' as const,
            summary: 'Immutable test event',
            serverTimestamp: new Date().toISOString(),
          },
          ...(db.rootSecurityEvents ?? []),
        ],
      };
      assert.throws(
        () =>
          executeServerErpMutation({
            db: seededDb,
            user: root,
            orgId: root.organisation_id,
            actionName: 'superAdminOverrideDelete',
            payload: {
              collection: 'rootSecurityEvents',
              recordId: evtId,
              reason: 'Attempted deletion',
            },
          }),
        /append-only/i
      );
    });

    // 17. Versioned MFA encryption & server restart persistence
    await test('17. Versioned MFA secret (v1:iv:tag:enc) survives server restart cache reset', async () => {
      const dbBefore = getErpStoreSync();
      const secBefore = ensureRootSecurityState(dbBefore);
      assert.ok(secBefore.encryptedTotpSecret?.startsWith('v1:'));
      assert.equal(secBefore.mfaKeyVersion, 'v1');

      // Simulate process restart with same SESSION_SECRET
      clearEnvCache();
      resetStoreCacheForTests();
      const dbAfter = await initializeErpStore();
      const secAfter = ensureRootSecurityState(dbAfter);
      const dec = decryptMfaSecretWithMeta(secAfter.encryptedTotpSecret!);
      assert.equal(dec.secret, totpSecret);
      assert.equal(dec.keyVersion, 'v1');
      assert.equal(dec.usedPreviousKey, false);
    });

    // 18. Key rotation migrates v1/legacy MFA secret to v2 with round-trip verification
    await test('18. SESSION_PREVIOUS_SECRETS migrates v1 secret to v2 on verify-mfa', async () => {
      // Simulate a fresh time-step code using a helper secret encrypted with keyV1
      const freshDbState = getErpStoreSync();
      const oldSec = ensureRootSecurityState(freshDbState);
      const currentEncrypted = oldSec.encryptedTotpSecret!;

      process.env.SESSION_SECRET = keyV2;
      process.env.SESSION_KEY_VERSION = 'v2';
      process.env.SESSION_PREVIOUS_SECRETS = keyV1;
      clearEnvCache();

      const mig = migrateMfaSecretToCurrentKey(currentEncrypted);
      assert.equal(mig.migrated, true);
      assert.equal(mig.mfaKeyVersion, 'v2');
      assert.ok(mig.encryptedTotpSecret.startsWith('v2:'));
      assert.equal(decryptMfaSecret(mig.encryptedTotpSecret), totpSecret);

      // Verify HTTP verify-mfa auto-migrates stored v1 secret to v2
      const step1 = await postJson(`${baseUrl}/api/root-auth/login`, {
        identifier: rootEmail,
        password: thirdStrongPwd,
      });
      assert.equal(step1.status, 200);
      assert.equal(step1.data.requiresMfa, true);
      const verifyOk = await postJson(`${baseUrl}/api/root-auth/verify-mfa`, {
        mfaChallengeToken: step1.data.mfaChallengeToken,
        code: backupCodes[2],
      });
      assert.equal(verifyOk.status, 200);
      const migratedSec = ensureRootSecurityState(getErpStoreSync());
      assert.ok(migratedSec.encryptedTotpSecret?.startsWith('v2:'));
      assert.equal(migratedSec.mfaKeyVersion, 'v2');
      assert.ok((getErpStoreSync().rootSecurityEvents ?? []).some((e) => e.eventType === 'ROOT_MFA_SECRET_MIGRATED'));
    });

    // 19. Incorrect encryption key returns 409 MFA_KEY_MISMATCH (no raw crypto crash)
    await test('19. Wrong SESSION_SECRET returns 409 MFA_KEY_MISMATCH without leaking crypto error', async () => {
      process.env.SESSION_SECRET = wrongKey;
      process.env.SESSION_KEY_VERSION = 'v3';
      delete process.env.SESSION_PREVIOUS_SECRETS;
      clearEnvCache();

      const step1 = await postJson(`${baseUrl}/api/root-auth/login`, {
        identifier: rootEmail,
        password: thirdStrongPwd,
      });
      assert.equal(step1.status, 200);
      const badKeyVerify = await postJson(`${baseUrl}/api/root-auth/verify-mfa`, {
        mfaChallengeToken: step1.data.mfaChallengeToken,
        code: backupCodes[3],
      });
      assert.equal(badKeyVerify.status, 409);
      const badKeyErr = badKeyVerify.data.error as { code?: string; message?: string; errorId?: string };
      assert.equal(badKeyVerify.data.code, 'MFA_KEY_MISMATCH');
      assert.equal(badKeyErr.code, 'MFA_KEY_MISMATCH');
      assert.ok(badKeyErr.errorId);
      assert.doesNotMatch(String(badKeyErr.message ?? ''), /Unsupported state/i);
    });

    // 20. Unauthorized recovery attempt & unconfirmed MFA reset blocked; confirmed OTP reset clears only MFA
    await test('20. Recovery with lost key rejects bad OTP, prompts explicit confirm, then resets only MFA & revokes sessions', async () => {
      const dbBefore = getErpStoreSync();
      const rootBefore = findSingleRootAccount(dbBefore)!;
      const userCountBefore = dbBefore.users.length;
      const { plainOtp, tokenRecord } = createRootRecoveryToken({ channel: 'EMAIL' });
      saveErpStore({
        ...dbBefore,
        rootSecurityState: { ...ensureRootSecurityState(dbBefore), recoveryTokens: [tokenRecord] },
      });

      const fourthStrongPwd = 'F0urth!Root#2029Delta';

      // Unauthorized / wrong OTP rejected
      const badOtp = await postJson(`${baseUrl}/api/root-auth/recovery/complete`, {
        identifier: rootEmail,
        otp: '000000',
        newPassword: fourthStrongPwd,
        resetUnreadableMfa: true,
      });
      assert.equal(badOtp.status, 400);
      assert.equal(ensureRootSecurityState(getErpStoreSync()).mfaEnabled, true);

      // Valid OTP WITHOUT explicit reset confirmation returns 409 canResetWithOtp: true
      const needsConfirm = await postJson(`${baseUrl}/api/root-auth/recovery/complete`, {
        identifier: rootEmail,
        otp: plainOtp,
        newPassword: fourthStrongPwd,
      });
      assert.equal(needsConfirm.status, 409);
      assert.equal(needsConfirm.data.code, 'MFA_KEY_MISMATCH');
      assert.equal(needsConfirm.data.canResetWithOtp, true);

      // Valid OTP WITH explicit resetUnreadableMfa: true clears ONLY unreadable MFA, rotates pwd, revokes all sessions
      const resetOk = await postJson(`${baseUrl}/api/root-auth/recovery/complete`, {
        identifier: rootEmail,
        otp: plainOtp,
        newPassword: fourthStrongPwd,
        resetUnreadableMfa: true,
      });
      assert.equal(resetOk.status, 200);
      assert.equal(resetOk.data.mfaResetRequired, true);

      const dbAfter = getErpStoreSync();
      assert.equal(dbAfter.users.length, userCountBefore);
      assert.equal(findSingleRootAccount(dbAfter)?.id, rootBefore.id);
      const secAfter = ensureRootSecurityState(dbAfter);
      assert.equal(secAfter.mfaEnabled, false);
      assert.equal(secAfter.encryptedTotpSecret, undefined);
      assert.equal(secAfter.recoveryCodes.length, 0);
      assert.equal(
        (dbAfter.activeSessions ?? []).filter((s) => s.userId === rootBefore.id && !s.revokedAt).length,
        0
      );
      assert.ok((dbAfter.rootSecurityEvents ?? []).some((e) => e.eventType === 'ROOT_MFA_RESET_AFTER_RECOVERY'));
    });

    // 21. Missing SESSION_SECRET falls back to persisted .local-secrets.json across restarts
    await test('21. Missing SESSION_SECRET persists fallback key across cache clears in isolated dir', () => {
      delete process.env.SESSION_SECRET;
      delete process.env.BACKUP_ENCRYPTION_KEY;
      clearEnvCache();
      const c1 = loadAndValidateEnv();
      assert.equal(c1.secretsMode, 'EPHEMERAL_FALLBACK');
      assert.ok(c1.sessionSecret.length >= 64);

      const sampleEncrypted = encryptMfaSecret('JBSWY3DPEHPK3PXP');
      clearEnvCache();
      const c2 = loadAndValidateEnv();
      assert.equal(c2.sessionSecret, c1.sessionSecret);
      assert.equal(decryptMfaSecret(sampleEncrypted), 'JBSWY3DPEHPK3PXP');
    });

    // 22. MFA replacement lifecycle + bypass block + invalidation after verify
    await test('22. MFA replacement blocks unauthorized bypass, keeps old MFA until confirm, invalidates old codes & revokes other sessions', async () => {
      // Restore known keyV2 config for fresh enrollment + replacement test
      process.env.SESSION_SECRET = keyV2;
      process.env.SESSION_KEY_VERSION = 'v2';
      process.env.SESSION_PREVIOUS_SECRETS = `v1:${keyV1}`;
      clearEnvCache();

      const fourthStrongPwd = 'F0urth!Root#2029Delta';
      const login1 = await postJson(`${baseUrl}/api/root-auth/login`, {
        identifier: rootEmail,
        password: fourthStrongPwd,
      });
      assert.equal(login1.status, 200);
      assert.equal(login1.data.ok, true);
      const tokenA = login1.data.token as string;

      // Enroll fresh MFA #1
      const enroll1 = await postJson(`${baseUrl}/api/root-auth/mfa/enroll`, { currentPassword: fourthStrongPwd }, tokenA);
      assert.equal(enroll1.status, 200);
      const secret1 = enroll1.data.manualKey as string;
      const confirm1 = await postJson(
        `${baseUrl}/api/root-auth/mfa/confirm`,
        { code: computeTotpCode(secret1) },
        tokenA
      );
      assert.equal(confirm1.status, 200);
      const codes1 = confirm1.data.recoveryCodes as string[];
      assert.equal(codes1.length, 10);

      // Sending resetUnreadableMfa=true when MFA IS decryptable MUST still require valid TOTP/backup code (no bypass!)
      const dbWithHealthy = getErpStoreSync();
      const { plainOtp: bypassOtp, tokenRecord: bypassRec } = createRootRecoveryToken({ channel: 'EMAIL' });
      saveErpStore({
        ...dbWithHealthy,
        rootSecurityState: { ...ensureRootSecurityState(dbWithHealthy), recoveryTokens: [bypassRec] },
      });
      const bypassAttempt = await postJson(`${baseUrl}/api/root-auth/recovery/complete`, {
        otp: bypassOtp,
        newPassword: 'F1fth!Root#2030Epsilon',
        resetUnreadableMfa: true,
      });
      assert.equal(bypassAttempt.status, 401);
      assert.equal(ensureRootSecurityState(getErpStoreSync()).mfaEnabled, true);

      // Create second session tokenB using backup code 0 from set #1
      const stepB = await postJson(`${baseUrl}/api/root-auth/login`, {
        identifier: rootEmail,
        password: fourthStrongPwd,
      });
      assert.equal(stepB.data.requiresMfa, true);
      const mfaB = await postJson(`${baseUrl}/api/root-auth/verify-mfa`, {
        mfaChallengeToken: stepB.data.mfaChallengeToken,
        code: codes1[0],
      });
      assert.equal(mfaB.status, 200);
      const tokenB = mfaB.data.token as string;

      // Attempting replacement WITHOUT valid current TOTP/backup code must fail with 401
      const deniedReplace = await postJson(
        `${baseUrl}/api/root-auth/mfa/enroll`,
        { currentPassword: fourthStrongPwd },
        tokenA
      );
      assert.equal(deniedReplace.status, 401);

      // Start replacement with valid password + backup code 1 from set #1
      const oldEncryptedBefore = ensureRootSecurityState(getErpStoreSync()).encryptedTotpSecret;
      const startReplace = await postJson(
        `${baseUrl}/api/root-auth/mfa/enroll`,
        { currentPassword: fourthStrongPwd, totpCode: codes1[1] },
        tokenA
      );
      assert.equal(startReplace.status, 200);
      assert.equal(startReplace.data.isReplacement, true);
      const secret2 = startReplace.data.manualKey as string;
      // Old MFA secret must remain untouched until confirm succeeds
      assert.equal(ensureRootSecurityState(getErpStoreSync()).encryptedTotpSecret, oldEncryptedBefore);

      // Confirm with wrong code fails and preserves old MFA secret
      const badConfirm = await postJson(`${baseUrl}/api/root-auth/mfa/confirm`, { code: '000000' }, tokenA);
      assert.equal(badConfirm.status, 400);
      assert.equal(ensureRootSecurityState(getErpStoreSync()).encryptedTotpSecret, oldEncryptedBefore);

      // Confirm with valid code replaces MFA, generates 10 fresh codes, invalidates old backup codes & revokes tokenB
      const goodConfirm = await postJson(
        `${baseUrl}/api/root-auth/mfa/confirm`,
        { code: computeTotpCode(secret2) },
        tokenA
      );
      assert.equal(goodConfirm.status, 200);
      assert.equal(goodConfirm.data.replaced, true);
      assert.equal(goodConfirm.data.recoveryCodes.length, 10);

      // tokenB must now be revoked!
      const revokedB = await getJson(`${baseUrl}/api/root-auth/profile`, tokenB);
      assert.equal(revokedB.status, 401);

      // Unused backup code from set #1 must now be rejected
      const oldCodeStep = await postJson(`${baseUrl}/api/root-auth/login`, {
        identifier: rootEmail,
        password: fourthStrongPwd,
      });
      const oldCodeTry = await postJson(`${baseUrl}/api/root-auth/verify-mfa`, {
        mfaChallengeToken: oldCodeStep.data.mfaChallengeToken,
        code: codes1[2],
      });
      assert.equal(oldCodeTry.status, 401);
      assert.ok((getErpStoreSync().rootSecurityEvents ?? []).some((e) => e.eventType === 'ROOT_MFA_REPLACED'));
      // Expire tokenB's session already revoked; verify tokenA works then force-expire and verify 401
      const okBeforeExpire = await getJson(`${baseUrl}/api/root-auth/profile`, tokenA);
      assert.equal(okBeforeExpire.status, 200);
      const dbExp = getErpStoreSync();
      const rootExp = findSingleRootAccount(dbExp)!;
      const activeA = (dbExp.activeSessions ?? []).find((s) => s.userId === rootExp.id && !s.revokedAt);
      assert.ok(activeA);
      saveErpStore({
        ...dbExp,
        activeSessions: (dbExp.activeSessions ?? []).map((s) =>
          s.sid === activeA.sid ? { ...s, expiresAt: new Date(Date.now() - 60_000).toISOString() } : s
        ),
      });
      const afterExpire = await getJson(`${baseUrl}/api/root-auth/profile`, tokenA);
      assert.equal(afterExpire.status, 401);
    });

    // 23. Explicit logout revokes active session immediately
    await test('23. Explicit revokeAll sessions logs out active session and rejects further requests', async () => {
      const db = getErpStoreSync();
      const root = findSingleRootAccount(db)!;
      const sid = `sid-logout-test-${crypto.randomUUID()}`;
      const logoutToken = signSessionToken({
        uid: root.id,
        orgId: root.organisation_id,
        isSuperDeveloper: true,
        sid,
      });
      const nowIso = new Date().toISOString();
      saveErpStore({
        ...db,
        activeSessions: [
          {
            sid,
            userId: root.id,
            organisation_id: root.organisation_id,
            createdAt: nowIso,
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            lastActiveAt: nowIso,
            ipOrDevice: '127.0.0.1',
            deviceInfo: 'Test Logout Device',
            mfaVerified: true,
          },
          ...(db.activeSessions ?? []),
        ],
      });
      const okBefore = await getJson(`${baseUrl}/api/root-auth/profile`, logoutToken);
      assert.equal(okBefore.status, 200);
      const rev = await postJson(`${baseUrl}/api/root-auth/sessions/revoke`, { revokeAll: true }, logoutToken);
      assert.equal(rev.status, 200);
      const afterRevoke = await getJson(`${baseUrl}/api/root-auth/profile`, logoutToken);
      assert.equal(afterRevoke.status, 401);
    });

    // 24. Corrupt .local-secrets.json refuses silent overwrite
    await test('24. Corrupt .local-secrets.json throws fatal error instead of silently overwriting keys', () => {
      const corruptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dharmendra-corrupt-keys-'));
      try {
        const keyFile = path.join(corruptDir, '.local-secrets.json');
        const original = '{not-valid-json';
        fs.writeFileSync(keyFile, original, 'utf8');
        process.env.ERP_DATA_DIR = corruptDir;
        delete process.env.SESSION_SECRET;
        delete process.env.BACKUP_ENCRYPTION_KEY;
        clearEnvCache();
        assert.throws(() => loadAndValidateEnv(), /Refusing to silently overwrite/i);
        assert.equal(fs.readFileSync(keyFile, 'utf8'), original);
      } finally {
        process.env.ERP_DATA_DIR = tmpDir;
        clearEnvCache();
        fs.rmSync(corruptDir, { recursive: true, force: true });
      }
    });

    // 25. Version-prefixed SESSION_PREVIOUS_SECRETS parses properly
    await test('25. Version-prefixed SESSION_PREVIOUS_SECRETS (v1:secret) decrypts legacy/v1 payloads cleanly', () => {
      process.env.SESSION_SECRET = keyV1;
      process.env.SESSION_KEY_VERSION = 'v1';
      delete process.env.SESSION_PREVIOUS_SECRETS;
      clearEnvCache();
      const v1Enc = encryptMfaSecret('KRSXG5CTMVRXEZLU');

      process.env.SESSION_SECRET = keyV2;
      process.env.SESSION_KEY_VERSION = 'v2';
      process.env.SESSION_PREVIOUS_SECRETS = `v1:${keyV1}`;
      clearEnvCache();
      const dec = decryptMfaSecretWithMeta(v1Enc);
      assert.equal(dec.secret, 'KRSXG5CTMVRXEZLU');
      assert.equal(dec.usedPreviousKey, true);
    });

    // 26. Assert live erp-store.json was NEVER touched by tests
    await test('26. Live server/data/erp-store.json remained 100% untouched during tests', () => {
      const liveHashAfter = fs.existsSync(liveStorePath)
        ? crypto.createHash('sha256').update(fs.readFileSync(liveStorePath)).digest('hex')
        : null;
      assert.equal(liveHashAfter, liveHashBefore);
    });

    console.log(`\nALL ${passed}/26 ROOT AUTH SECURITY TESTS PASSED`);
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    clearEnvCache();
    resetStoreCacheForTests();
  }
}

main().catch((err) => {
  console.error('ROOT AUTH SECURITY TEST FAILED:', err);
  process.exit(1);
});
