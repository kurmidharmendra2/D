import type { NextFunction, Request, Response, Router } from 'express';
import { asyncHandler } from './apiResponse.ts';
import { buildPrivilegesForRole } from '../src/data/erpDemoSeed.ts';
import type { ErpDatabaseState, ErpUser, RootSecurityProfileState } from '../src/types/erp.ts';
import { loadAndValidateEnv } from './envConfig.ts';
import {
  LOCKOUT_DURATION_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  formatRemainingLockout,
  flushPendingPostgresWrites,
  flushPendingPostgresWritesChecked,
  getErpStoreSync,
  isSuperSuperAdmin,
  isUserLockedOut,
  sanitizeUserForClient,
  saveErpStore,
  signSessionToken,
  verifySecret,
  verifySessionToken,
  withLoginLock,
  type SessionClaims,
} from './erpStore.ts';
import { upsertUserToPostgres } from './pgAdapter.ts';
import { resolveTrustedClientIp } from './rateLimiter.ts';
import { dispatchRecoveryOtp, getDeliveryRelayStatus } from './notificationRelay.ts';
import {
  appendRootSecurityEvent,
  buildOtpAuthUri,
  consumeRecoveryCode,
  createRootRecoveryToken,
  decryptMfaSecret,
  encryptMfaSecret,
  ensureRootSecurityState,
  findSingleRootAccount,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRootPassword,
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

interface AuthedRequest extends Request {
  authClaims?: SessionClaims;
  authUser?: ErpUser;
}

export interface RootAuthRouteDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
}

// Simple in-memory sliding-window rate limiter for root recovery & MFA endpoints
const rateBuckets = new Map<string, number[]>();
function allowRate(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= maxRequests) {
    rateBuckets.set(key, hits);
    return false;
  }
  hits.push(now);
  rateBuckets.set(key, hits);
  return true;
}

function getDeviceInfo(req: Request): string {
  return String(req.headers['user-agent'] || 'Unknown Device').slice(0, 140);
}

function normalizeEmailOrMobile(raw: string): { channel: 'EMAIL' | 'MOBILE'; value: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes('@')) {
    const email = trimmed.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? { channel: 'EMAIL', value: email } : null;
  }
  const compact = trimmed.replace(/[\s\-()]/g, '');
  const e164 = compact.startsWith('+') ? compact : /^\d{10}$/.test(compact) ? `+91${compact}` : compact;
  return /^\+[1-9]\d{6,14}$/.test(e164) ? { channel: 'MOBILE', value: e164 } : null;
}

function buildSafeProfileResponse(db: ErpDatabaseState, root: ErpUser, currentSid?: string) {
  const sec = ensureRootSecurityState(db);
  const nowIso = new Date().toISOString();
  const sessions = (db.activeSessions ?? [])
    .filter((s) => s.userId === root.id && !s.revokedAt && s.expiresAt > nowIso)
    .map((s) => ({
      sid: s.sid,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      lastActiveAt: s.lastActiveAt || s.createdAt,
      ipOrDevice: s.ipOrDevice || 'Unknown',
      deviceInfo: s.deviceInfo || 'Unknown Device',
      mfaVerified: Boolean(s.mfaVerified),
      isCurrent: s.sid === currentSid,
    }));
  const unusedCodesCount = sec.recoveryCodes.filter((c) => !c.usedAt).length;
  const emailDisplay = root.email ? `${root.email[0]}***@${root.email.split('@')[1] || ''}` : '';
  const mobileDisplay = root.mobile ? `***${root.mobile.slice(-4)}` : '';

  return {
    account: {
      id: root.id,
      name: root.name,
      organisationId: root.organisation_id,
      roleTemplate: root.roleTemplate,
      roleTitle: root.roleTitle,
      status: root.status,
      maskedEmail: emailDisplay,
      maskedMobile: mobileDisplay,
      lastLoginAt: root.lastSuccessfulLoginAt || null,
      lastFailedLoginAt: root.lastFailedLoginAt || null,
      passwordLastChangedAt: root.passwordLastChangedAt || null,
      mustChangePassword: Boolean(root.mustChangePassword),
      bootstrapCompleted: sec.bootstrapCompleted,
      bootstrapSource: sec.bootstrapSource || null,
      bootstrapCompletedAt: sec.bootstrapCompletedAt || null,
    },
    mfa: {
      enabled: sec.mfaEnabled,
      enrolledAt: sec.mfaEnrolledAt || null,
      lastVerifiedAt: sec.lastMfaVerifiedAt || null,
      unusedRecoveryCodesCount: unusedCodesCount,
      keyVersion: sec.mfaKeyVersion || (sec.encryptedTotpSecret ? 'legacy' : null),
      keyHealth: !sec.mfaEnabled || !sec.encryptedTotpSecret
        ? 'NOT_ENROLLED'
        : (() => {
            try {
              const mig = migrateMfaSecretToCurrentKey(sec.encryptedTotpSecret);
              return mig.migrated ? 'NEEDS_KEY_MIGRATION' : 'HEALTHY';
            } catch {
              return 'KEY_MISMATCH';
            }
          })(),
      policy: 'MANDATORY_TOTP_PLUS_BACKUP_CODES',
    },
    recovery: {
      hint: sec.recoveryHint || '',
      recoveryEmailMasked: sec.recoveryEmail ? `${sec.recoveryEmail[0]}***@${sec.recoveryEmail.split('@')[1] || ''}` : '',
      recoveryEmailVerified: sec.recoveryEmailVerified,
      recoveryMobileMasked: sec.recoveryMobile ? `***${sec.recoveryMobile.slice(-4)}` : '',
      recoveryMobileVerified: sec.recoveryMobileVerified,
      emergencyContactName: sec.emergencyContactName || '',
      emergencyContactPhoneMasked: sec.emergencyContactPhone ? `***${sec.emergencyContactPhone.slice(-4)}` : '',
      emergencyCodeActive: Boolean(
        sec.emergencyCodeHash &&
          !sec.emergencyCodeUsedAt &&
          sec.emergencyCodeExpiresAt &&
          Date.parse(sec.emergencyCodeExpiresAt) > Date.now()
      ),
      emergencyCodeExpiresAt: sec.emergencyCodeExpiresAt || null,
      externalDeliveryConfigured: getDeliveryRelayStatus().anyConfigured,
      emailDeliveryConfigured: getDeliveryRelayStatus().emailConfigured,
      smsDeliveryConfigured: getDeliveryRelayStatus().smsConfigured,
    },
    activeSessions: sessions,
    securityEvents: (db.rootSecurityEvents ?? [])
      .filter((e) => e.userId === root.id)
      .slice(0, 60),
    passwordPolicy: {
      minLength: 12,
      requiresUpperLowerDigitSymbol: true,
      historyCount: 5,
      inactivityTimeoutMinutes: Math.max(5, Math.min(240, Number(process.env.ROOT_SESSION_INACTIVITY_MINUTES) || 30)),
    },
  };
}

function revokeUserSessions(db: ErpDatabaseState, userId: string, exceptSid?: string): ErpDatabaseState {
  const nowIso = new Date().toISOString();
  const toRevoke = (db.activeSessions ?? [])
    .filter((s) => s.userId === userId && !s.revokedAt && s.sid !== exceptSid)
    .map((s) => s.sid);
  return {
    ...db,
    revokedSessionIds: [...new Set([...toRevoke, ...(db.revokedSessionIds ?? [])])].slice(0, 1000),
    activeSessions: (db.activeSessions ?? []).map((s) =>
      s.userId === userId && s.sid !== exceptSid && !s.revokedAt ? { ...s, revokedAt: nowIso } : s
    ),
  };
}

export function mountRootAuthRoutes(router: Router, deps: RootAuthRouteDeps): void {
  const { requireAuth } = deps;

  const requireRootOnly = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const actor = req.authUser;
    if (!actor || !isSuperSuperAdmin(actor)) {
      res.status(403).json({
        ok: false,
        error: 'Access denied. Endpoint restricted strictly to authenticated SUPER_SUPER_DEVELOPER.',
      });
      return;
    }
    next();
  };

  // 1. Safe public status check (never exposes email, mobile, hash, or account ID)
  router.get('/root-auth/status', (_req, res) => {
    const db = getErpStoreSync();
    const cfg = loadAndValidateEnv();
    const root = findSingleRootAccount(db);
    const sec = ensureRootSecurityState(db);
    const hasBootstrapEnv = Boolean((process.env.SUPER_DEV_BOOTSTRAP_PASSWORD || '').trim());
    const needsClaim = !root || (!sec.bootstrapCompleted && !root.passwordHash);
    res.json({
      ok: true,
      rootAccountExists: Boolean(root),
      bootstrapRequired: needsClaim && !hasBootstrapEnv,
      bootstrapCompleted: sec.bootstrapCompleted,
      mfaEnabled: Boolean(root && sec.mfaEnabled),
      envIdentityConfigured: Boolean(cfg.superDevEmail || cfg.superDevMobile),
      externalDeliveryConfigured: getDeliveryRelayStatus().anyConfigured,
      emailDeliveryConfigured: getDeliveryRelayStatus().emailConfigured,
      smsDeliveryConfigured: getDeliveryRelayStatus().smsConfigured,
    });
  });

  // 2. One-Time First-Run Bootstrap Claim (ONLY when uninitialized — never creates duplicate root!)
  router.post('/root-auth/bootstrap-claim', asyncHandler(async (req, res) => {
    const clientIp = resolveTrustedClientIp(req);
    if (!allowRate(`root-bootstrap:${clientIp}`, 5, 15 * 60 * 1000)) {
      res.status(429).json({ ok: false, error: 'Too many bootstrap attempts. Wait 15 minutes.' });
      return;
    }
    await withLoginLock('ROOT_BOOTSTRAP', async () => {
      let db = getErpStoreSync();
      const sec = ensureRootSecurityState(db);
      const existingRoot = findSingleRootAccount(db);
      const hasBootstrapEnv = Boolean((process.env.SUPER_DEV_BOOTSTRAP_PASSWORD || '').trim());

      if (hasBootstrapEnv) {
        res.status(403).json({
          ok: false,
          error: 'Environment bootstrap secret is configured; claim flow is locked. Sign in with the provisioned temporary credential.',
        });
        return;
      }
      if (existingRoot && (sec.bootstrapCompleted || existingRoot.passwordHash)) {
        res.status(403).json({
          ok: false,
          error: 'Super-Super Admin bootstrap is already completed and permanently locked.',
        });
        return;
      }

      const rawName = String(req.body?.name || 'Root Platform Developer').trim().slice(0, 80);
      const rawIdentifier = String(req.body?.email || req.body?.identifier || '').trim();
      const parsed = normalizeEmailOrMobile(rawIdentifier);
      if (!parsed || parsed.channel !== 'EMAIL') {
        res.status(400).json({ ok: false, error: 'Provide a valid owner email address for the root account.' });
        return;
      }
      const rawMobile = String(req.body?.mobile || '').trim();
      const parsedMobile = rawMobile ? normalizeEmailOrMobile(rawMobile) : null;
      const newPassword = String(req.body?.password || '');
      const check = validateRootStrongPassword(newPassword);
      if (!check.ok) {
        res.status(400).json({ ok: false, error: check.error });
        return;
      }

      const nowIso = new Date().toISOString();
      const pwdHash = hashRootPassword(newPassword);
      const cfg = loadAndValidateEnv();
      const rootEmail = cfg.superDevEmail || parsed.value;
      const rootMobile = cfg.superDevMobile || (parsedMobile?.channel === 'MOBILE' ? parsedMobile.value : '');

      const rootUser: ErpUser = existingRoot
        ? {
            ...existingRoot,
            name: rawName || existingRoot.name,
            email: rootEmail,
            mobile: rootMobile || existingRoot.mobile,
            status: 'ACTIVE',
            passwordHash: pwdHash,
            mustChangePassword: false,
            passwordLastChangedAt: nowIso,
            failedLoginAttempts: 0,
            lockedUntil: null,
          }
        : {
            id: 'usr-super-dev',
            organisation_id: db.organisations[0]?.organisation_id || 'ORG-DEMO',
            name: rawName,
            email: rootEmail,
            mobile: rootMobile,
            department: 'Executive Management',
            roleTitle: 'Super-Super Developer (Root)',
            roleTemplate: 'SUPER_SUPER_DEVELOPER',
            status: 'ACTIVE',
            isSuperAdmin: true,
            isSuperDeveloper: true,
            passwordHash: pwdHash,
            mustChangePassword: false,
            passwordLastChangedAt: nowIso,
            failedLoginAttempts: 0,
            lockedUntil: null,
            privileges: buildPrivilegesForRole('SUPER_SUPER_DEVELOPER'),
            createdAt: nowIso,
          };

      const nextSec: RootSecurityProfileState = {
        ...sec,
        bootstrapCompleted: true,
        bootstrapSource: 'FIRST_RUN_CLAIM',
        bootstrapCompletedAt: nowIso,
        passwordHistoryHashes: pushPasswordHistory(sec.passwordHistoryHashes, pwdHash),
        recoveryEmail: rootEmail,
        recoveryEmailVerified: true,
        recoveryMobile: rootMobile || undefined,
        recoveryMobileVerified: Boolean(rootMobile),
      };

      const nextUsers = existingRoot
        ? db.users.map((u) => (u.id === existingRoot.id ? rootUser : u))
        : [rootUser, ...db.users];

      db = { ...db, users: nextUsers, rootSecurityState: nextSec };
      db = appendRootSecurityEvent(db, rootUser, {
        eventType: 'ROOT_BOOTSTRAP_CLAIMED',
        outcome: 'SUCCESS',
        summary: 'Single Super-Super Admin account provisioned via one-time claim; bootstrap locked permanently.',
        ipAddress: clientIp,
        deviceInfo: getDeviceInfo(req),
      });
      saveErpStore(db);
      const flushRes = await flushPendingPostgresWritesChecked();
      if (!flushRes.ok) {
        res.status(503).json({
          ok: false,
          code: 'DB_PERSIST_FAILED',
          error: 'Unable to persist root account to PostgreSQL.',
        });
        return;
      }
      if (loadAndValidateEnv().databaseUrl) {
        const regRes = await upsertUserToPostgres(rootUser);
        if (!regRes.ok) {
          res.status(503).json({
            ok: false,
            code: 'DB_REGISTRY_SYNC_FAILED',
            error: 'Unable to sync root account to PostgreSQL user registry.',
          });
          return;
        }
      }

      res.status(201).json({
        ok: true,
        message: 'Super-Super Admin initialized and bootstrap locked. Sign in and enroll Authenticator MFA immediately.',
        accountId: rootUser.id,
      });
    });
  }));

  // 3. Step 1: Super-Super Admin Login (Email/Mobile + Password -> MFA challenge or MFA-setup session)
  router.post('/root-auth/login', asyncHandler(async (req, res) => {
    const clientIp = resolveTrustedClientIp(req);
    if (!allowRate(`root-login:${clientIp}`, 12, 10 * 60 * 1000)) {
      res.status(429).json({ ok: false, error: 'Too many sign-in attempts. Wait before retrying.' });
      return;
    }
    const parsed = normalizeEmailOrMobile(String(req.body?.identifier || ''));
    const password = String(req.body?.password || '');
    if (!parsed || !password) {
      res.status(400).json({ ok: false, error: 'Enter a valid email/mobile and password.' });
      return;
    }

    await withLoginLock(`ROOT_LOGIN:${parsed.value}`, async () => {
      let db = getErpStoreSync();
      const root = findSingleRootAccount(db);
      const idMatches =
        root &&
        ((parsed.channel === 'EMAIL' && root.email?.toLowerCase() === parsed.value) ||
          (parsed.channel === 'MOBILE' && root.mobile === parsed.value));
      if (!root || !idMatches) {
        res.status(401).json({ ok: false, error: 'Invalid root credentials.' });
        return;
      }

      const lockState = isUserLockedOut(root);
      if (lockState.locked && lockState.lockedUntil) {
        res.status(423).json({
          ok: false,
          code: 'ACCOUNT_LOCKED',
          lockedUntil: lockState.lockedUntil,
          remainingMs: lockState.remainingMs,
          error: `Root account locked. Try again in ${formatRemainingLockout(lockState.remainingMs)} or use Recovery.`,
        });
        return;
      }

      const sec = ensureRootSecurityState(db);
      const validPassword = Boolean(root.passwordHash && verifySecret(password, root.passwordHash));
      const validEmergency = !validPassword && verifyEmergencyAccessCode(sec, password);

      if (!validPassword && !validEmergency) {
        const effAttempts = root.lockedUntil && !lockState.locked ? 0 : root.failedLoginAttempts ?? 0;
        const nextAttempts = effAttempts + 1;
        const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;
        const nextLockedUntil = shouldLock ? new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString() : null;
        db = {
          ...db,
          users: db.users.map((u) =>
            u.id === root.id
              ? { ...u, failedLoginAttempts: nextAttempts, lockedUntil: nextLockedUntil, lastFailedLoginAt: new Date().toISOString() }
              : u
          ),
        };
        db = appendRootSecurityEvent(db, root, {
          eventType: shouldLock ? 'ROOT_LOGIN_LOCKOUT' : 'ROOT_LOGIN_FAILED',
          outcome: shouldLock ? 'ALERT' : 'FAILURE',
          summary: shouldLock ? 'Account locked for 3 hours after 3 failed password attempts.' : `Failed attempt ${nextAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS}.`,
          ipAddress: clientIp,
          deviceInfo: getDeviceInfo(req),
        });
        saveErpStore(db);
        res.status(shouldLock ? 423 : 401).json({
          ok: false,
          code: shouldLock ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
          lockedUntil: nextLockedUntil,
          remainingAttempts: Math.max(0, MAX_FAILED_LOGIN_ATTEMPTS - nextAttempts),
          error: shouldLock
            ? 'Account locked for 3 hours after 3 consecutive failed attempts.'
            : `Invalid credentials. ${Math.max(0, MAX_FAILED_LOGIN_ATTEMPTS - nextAttempts)} attempt(s) left.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      if (validEmergency) {
        db = {
          ...db,
          rootSecurityState: { ...sec, emergencyCodeUsedAt: nowIso },
        };
        db = appendRootSecurityEvent(db, root, {
          eventType: 'ROOT_EMERGENCY_CODE_USED',
          outcome: 'ALERT',
          summary: 'Single-use emergency access code consumed; password rotation mandatory.',
          ipAddress: clientIp,
          deviceInfo: getDeviceInfo(req),
        });
      }

      // If MFA is enrolled, DO NOT issue session cookie yet — issue signed short-lived MFA challenge
      if (sec.mfaEnabled && sec.encryptedTotpSecret && !validEmergency) {
        const challengeToken = signMfaChallengeToken({ uid: root.id, orgId: root.organisation_id, ip: clientIp });
        saveErpStore(db);
        res.json({
          ok: true,
          requiresMfa: true,
          mfaChallengeToken: challengeToken,
          message: 'Enter the 6-digit Authenticator code or a single-use Backup Recovery Code.',
        });
        return;
      }

      // MFA not yet enrolled (or single-use emergency code): issue session flagged for immediate MFA enrollment
      const cleanedRoot: ErpUser = {
        ...root,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastSuccessfulLoginAt: nowIso,
        mustChangePassword: validEmergency ? true : root.mustChangePassword,
      };
      const token = signSessionToken({
        uid: cleanedRoot.id,
        orgId: cleanedRoot.organisation_id,
        isSuperDeveloper: true,
      });
      const claims = verifySessionToken(token)!;
      db = {
        ...db,
        users: db.users.map((u) => (u.id === root.id ? cleanedRoot : u)),
        activeSessions: [
          {
            sid: claims.sid,
            userId: cleanedRoot.id,
            organisation_id: cleanedRoot.organisation_id,
            createdAt: nowIso,
            expiresAt: new Date(claims.exp).toISOString(),
            lastActiveAt: nowIso,
            mfaVerified: false,
            deviceInfo: getDeviceInfo(req),
            ipOrDevice: clientIp,
          },
          ...(db.activeSessions ?? []),
        ].slice(0, 200),
      };
      db = appendRootSecurityEvent(db, cleanedRoot, {
        eventType: 'ROOT_LOGIN_SUCCESS_NO_MFA',
        outcome: 'ALERT',
        summary: 'Signed in without enrolled MFA; complete Authenticator MFA enrollment inside Profile -> Security.',
        ipAddress: clientIp,
        sessionId: claims.sid,
        deviceInfo: getDeviceInfo(req),
      });
      saveErpStore(db);
      await flushPendingPostgresWrites();
      res.setHeader('Set-Cookie', buildSessionCookieHeader(token));
      res.json({
        ok: true,
        requiresMfa: false,
        mfaEnrollmentRecommended: !sec.mfaEnabled,
        token,
        user: sanitizeUserForClient(cleanedRoot),
      });
    });
  }));

  // 4. Step 2: Verify MFA Challenge (TOTP with replay protection OR single-use Backup Recovery Code)
  router.post('/root-auth/verify-mfa', asyncHandler(async (req, res) => {
    const clientIp = resolveTrustedClientIp(req);
    if (!allowRate(`root-mfa:${clientIp}`, 10, 5 * 60 * 1000)) {
      res.status(429).json({ ok: false, error: 'Too many MFA verification attempts. Wait 5 minutes.' });
      return;
    }
    const challengeToken = String(req.body?.mfaChallengeToken || '');
    const code = String(req.body?.code || '').trim();
    const chal = verifyMfaChallengeToken(challengeToken);
    if (!chal) {
      res.status(401).json({ ok: false, error: 'MFA challenge expired or invalid. Sign in again.' });
      return;
    }

    await withLoginLock(`ROOT_MFA:${chal.uid}`, async () => {
      let db = getErpStoreSync();
      const root = findSingleRootAccount(db);
      const sec = ensureRootSecurityState(db);
      if (!root || root.id !== chal.uid || !sec.mfaEnabled || !sec.encryptedTotpSecret) {
        res.status(401).json({ ok: false, error: 'MFA session invalid.' });
        return;
      }
      if (!allowRate(`root-mfa-uid:${chal.uid}`, 10, 5 * 60 * 1000)) {
        res.status(429).json({ ok: false, error: 'Too many MFA verification attempts. Wait 5 minutes.' });
        return;
      }
      if (sec.usedMfaChallengeIds.includes(chal.jti)) {
        res.status(401).json({ ok: false, error: 'MFA challenge already consumed. Sign in again.' });
        return;
      }

      let secret: string;
      let migratedPayload: { migrated: boolean; encryptedTotpSecret: string; mfaKeyVersion: string } | null = null;
      try {
        migratedPayload = migrateMfaSecretToCurrentKey(sec.encryptedTotpSecret);
        secret = decryptMfaSecret(migratedPayload.encryptedTotpSecret);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Stored MFA secret cannot be decrypted with the current server key.';
        db = appendRootSecurityEvent(db, root, {
          eventType: 'ROOT_MFA_DECRYPT_ERROR',
          outcome: 'ALERT',
          summary: 'MFA secret decryption failed due to server key mismatch.',
          ipAddress: clientIp,
          deviceInfo: getDeviceInfo(req),
        });
        saveErpStore(db);
        res.status(409).json({ ok: false, code: 'MFA_KEY_MISMATCH', error: msg });
        return;
      }
      const totpRes = verifyTotpCode(secret, code, sec.lastUsedTotpStep);
      let usedRecovery = false;
      let nextSec = migratedPayload?.migrated
        ? {
            ...sec,
            encryptedTotpSecret: migratedPayload.encryptedTotpSecret,
            mfaKeyVersion: migratedPayload.mfaKeyVersion,
          }
        : sec;

      if (totpRes.valid) {
        nextSec = {
          ...nextSec,
          lastUsedTotpStep: totpRes.matchedStep,
          lastMfaVerifiedAt: new Date().toISOString(),
          usedMfaChallengeIds: [chal.jti, ...nextSec.usedMfaChallengeIds].slice(0, 100),
        };
      } else {
        const recRes = consumeRecoveryCode(nextSec.recoveryCodes, code);
        if (!recRes.valid) {
          db = appendRootSecurityEvent(db, root, {
            eventType: totpRes.replayed ? 'ROOT_MFA_REPLAY_BLOCKED' : 'ROOT_MFA_FAILED',
            outcome: 'FAILURE',
            summary: totpRes.replayed ? 'Replayed TOTP code rejected.' : 'Invalid Authenticator or backup recovery code.',
            ipAddress: clientIp,
            deviceInfo: getDeviceInfo(req),
          });
          saveErpStore(db);
          res.status(401).json({
            ok: false,
            error: totpRes.replayed
              ? 'Code already used. Wait for the next 30-second code.'
              : 'Invalid 6-digit Authenticator code or backup recovery code.',
          });
          return;
        }
        usedRecovery = true;
        nextSec = {
          ...nextSec,
          recoveryCodes: recRes.updatedCodes,
          lastMfaVerifiedAt: new Date().toISOString(),
          usedMfaChallengeIds: [chal.jti, ...nextSec.usedMfaChallengeIds].slice(0, 100),
        };
      }

      if (migratedPayload?.migrated) {
        db = appendRootSecurityEvent(db, root, {
          eventType: 'ROOT_MFA_SECRET_MIGRATED',
          outcome: 'SUCCESS',
          summary: `MFA secret re-encrypted and verified under key version ${migratedPayload.mfaKeyVersion}.`,
          ipAddress: clientIp,
          deviceInfo: getDeviceInfo(req),
        });
      }

      const nowIso = new Date().toISOString();
      const cleanedRoot: ErpUser = {
        ...root,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastSuccessfulLoginAt: nowIso,
      };
      const token = signSessionToken({
        uid: cleanedRoot.id,
        orgId: cleanedRoot.organisation_id,
        isSuperDeveloper: true,
      });
      const claims = verifySessionToken(token)!;
      db = {
        ...db,
        users: db.users.map((u) => (u.id === root.id ? cleanedRoot : u)),
        rootSecurityState: nextSec,
        activeSessions: [
          {
            sid: claims.sid,
            userId: cleanedRoot.id,
            organisation_id: cleanedRoot.organisation_id,
            createdAt: nowIso,
            expiresAt: new Date(claims.exp).toISOString(),
            lastActiveAt: nowIso,
            mfaVerified: true,
            deviceInfo: getDeviceInfo(req),
            ipOrDevice: clientIp,
          },
          ...(db.activeSessions ?? []),
        ].slice(0, 200),
      };
      db = appendRootSecurityEvent(db, cleanedRoot, {
        eventType: usedRecovery ? 'ROOT_LOGIN_BACKUP_CODE' : 'ROOT_LOGIN_MFA_SUCCESS',
        outcome: usedRecovery ? 'ALERT' : 'SUCCESS',
        summary: usedRecovery
          ? 'Signed in using a single-use backup recovery code.'
          : 'Authenticated via Password + TOTP MFA.',
        ipAddress: clientIp,
        sessionId: claims.sid,
        deviceInfo: getDeviceInfo(req),
      });
      saveErpStore(db);
      await flushPendingPostgresWrites();

      res.setHeader('Set-Cookie', buildSessionCookieHeader(token));
      res.json({ ok: true, usedRecoveryCode: usedRecovery, token, user: sanitizeUserForClient(cleanedRoot) });
    });
  }));

  // 5. Non-Enumerating Forgot Password Initiation (real SMTP / Fast2SMS dispatch when configured)
  router.post('/root-auth/recovery/initiate', asyncHandler(async (req, res) => {
    const clientIp = resolveTrustedClientIp(req);
    if (!allowRate(`root-rec-init:${clientIp}`, 4, 15 * 60 * 1000)) {
      res.status(429).json({ ok: false, error: 'Too many recovery requests. Please wait 15 minutes.' });
      return;
    }
    const parsed = normalizeEmailOrMobile(String(req.body?.identifier || ''));
    const genericMsg =
      'If the registered contact matches a protected root account, a short-lived recovery code has been prepared for the verified channel.';
    if (!parsed) {
      res.json({ ok: true, message: genericMsg });
      return;
    }

    let db = getErpStoreSync();
    const root = findSingleRootAccount(db);
    const matches =
      root &&
      ((parsed.channel === 'EMAIL' &&
        (root.email?.toLowerCase() === parsed.value || db.rootSecurityState?.recoveryEmail?.toLowerCase() === parsed.value)) ||
        (parsed.channel === 'MOBILE' &&
          (root.mobile === parsed.value || db.rootSecurityState?.recoveryMobile === parsed.value)));

    if (!root || !matches) {
      res.json({ ok: true, message: genericMsg });
      return;
    }

    const sec = ensureRootSecurityState(db);
    const { plainOtp, tokenRecord } = createRootRecoveryToken({
      channel: parsed.channel,
      requestedIp: clientIp,
    });
    const dispatchResult = await dispatchRecoveryOtp({
      channel: parsed.channel,
      recipient: parsed.value,
      otp: plainOtp,
      ttlMinutes: 10,
    });

    db = {
      ...db,
      rootSecurityState: {
        ...sec,
        recoveryTokens: [tokenRecord, ...sec.recoveryTokens].slice(0, 20),
      },
    };
    db = appendRootSecurityEvent(db, root, {
      eventType:
        dispatchResult.status === 'DISPATCHED'
          ? 'ROOT_RECOVERY_INITIATED'
          : dispatchResult.status === 'DELIVERY_FAILED'
            ? 'ROOT_RECOVERY_DELIVERY_FAILED'
            : 'ROOT_RECOVERY_INITIATED',
      outcome: dispatchResult.status === 'DELIVERY_FAILED' ? 'FAILURE' : 'ALERT',
      summary: `Short-lived recovery token generated for ${parsed.channel} (relay: ${dispatchResult.provider}, status: ${dispatchResult.status}${dispatchResult.error ? ` — ${dispatchResult.error}` : ''}).`,
      ipAddress: clientIp,
      deviceInfo: getDeviceInfo(req),
    });
    saveErpStore(db);

    res.json({
      ok: true,
      message: genericMsg,
      deliveryStatus: dispatchResult.status,
      hintAvailable: Boolean(sec.recoveryHint),
    });
  }));

  // 6. Complete Recovery (Short-lived OTP + MFA/Recovery-Code fallback + Strong Password + Session Revocation)
  router.post('/root-auth/recovery/complete', asyncHandler(async (req, res) => {
    const clientIp = resolveTrustedClientIp(req);
    if (!allowRate(`root-rec-comp:${clientIp}`, 6, 15 * 60 * 1000)) {
      res.status(429).json({ ok: false, error: 'Too many recovery attempts. Wait 15 minutes.' });
      return;
    }
    const otp = String(req.body?.otp || '').trim();
    const mfaOrBackupCode = String(req.body?.mfaOrBackupCode || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!otp || !newPassword) {
      res.status(400).json({ ok: false, error: 'Verification code and new strong password are required.' });
      return;
    }

    await withLoginLock('ROOT_RECOVERY_COMPLETE', () => {
      let db = getErpStoreSync();
      const root = findSingleRootAccount(db);
      if (!root) {
        res.status(400).json({ ok: false, error: 'Recovery verification failed.' });
        return;
      }
      const sec = ensureRootSecurityState(db);
      const tokenCheck = verifyRootRecoveryToken(sec.recoveryTokens, otp);
      if (!tokenCheck.valid) {
        db = { ...db, rootSecurityState: { ...sec, recoveryTokens: tokenCheck.updatedTokens } };
        db = appendRootSecurityEvent(db, root, {
          eventType: 'ROOT_RECOVERY_FAILED',
          outcome: 'FAILURE',
          summary: tokenCheck.reason || 'Invalid recovery OTP.',
          ipAddress: clientIp,
          deviceInfo: getDeviceInfo(req),
        });
        saveErpStore(db);
        res.status(400).json({ ok: false, error: tokenCheck.reason || 'Recovery verification failed.' });
        return;
      }

      let nextRecoveryCodes = sec.recoveryCodes;
      let nextStep = sec.lastUsedTotpStep;
      let nextMfaEnabled = sec.mfaEnabled;
      let nextEncryptedSecret = sec.encryptedTotpSecret;
      let nextPendingSecret = sec.pendingEncryptedTotpSecret;
      let nextMfaKeyVersion = sec.mfaKeyVersion;
      let mfaWasReset = false;
      const resetUnreadableMfa = Boolean(req.body?.resetUnreadableMfa);

      if (sec.mfaEnabled && sec.encryptedTotpSecret) {
        let secret: string | null = null;
        try {
          const mig = migrateMfaSecretToCurrentKey(sec.encryptedTotpSecret);
          secret = decryptMfaSecret(mig.encryptedTotpSecret);
          if (mig.migrated) {
            nextEncryptedSecret = mig.encryptedTotpSecret;
            nextMfaKeyVersion = mig.mfaKeyVersion;
          }
        } catch (err) {
          if (!resetUnreadableMfa) {
            res.status(409).json({
              ok: false,
              code: 'MFA_KEY_MISMATCH',
              canResetWithOtp: true,
              error: err instanceof Error ? err.message : 'MFA secret decryption failed.',
            });
            return;
          }
          // Previous key permanently unavailable AND owner verified via single-use recovery OTP:
          // reset ONLY the affected unreadable MFA enrollment so fresh enrollment can proceed.
          mfaWasReset = true;
          nextMfaEnabled = false;
          nextEncryptedSecret = undefined;
          nextPendingSecret = undefined;
          nextMfaKeyVersion = undefined;
          nextStep = undefined;
          nextRecoveryCodes = [];
        }

        if (secret !== null) {
          const totp = verifyTotpCode(secret, mfaOrBackupCode, sec.lastUsedTotpStep);
          if (totp.valid) {
            nextStep = totp.matchedStep;
          } else {
            const rec = consumeRecoveryCode(sec.recoveryCodes, mfaOrBackupCode);
            if (!rec.valid) {
              const matchedId = tokenCheck.matchedTokenId;
              const bumpedTokens = sec.recoveryTokens.map((t) =>
                t.id === matchedId ? { ...t, attempts: t.attempts + 1 } : t
              );
              db = { ...db, rootSecurityState: { ...sec, recoveryTokens: bumpedTokens } };
              db = appendRootSecurityEvent(db, root, {
                eventType: 'ROOT_RECOVERY_MFA_FAILED',
                outcome: 'FAILURE',
                summary: 'Invalid Authenticator TOTP or backup recovery code during password recovery.',
                ipAddress: clientIp,
                deviceInfo: getDeviceInfo(req),
              });
              saveErpStore(db);
              res.status(401).json({ ok: false, error: 'Valid Authenticator TOTP code or unused Backup Recovery Code is required.' });
              return;
            }
            nextRecoveryCodes = rec.updatedCodes;
          }
        }
      }

      const pwdCheck = validateRootStrongPassword(newPassword, root.passwordHash, sec.passwordHistoryHashes);
      if (!pwdCheck.ok) {
        res.status(400).json({ ok: false, error: pwdCheck.error });
        return;
      }

      const nowIso = new Date().toISOString();
      const newHash = hashRootPassword(newPassword);
      db = {
        ...db,
        users: db.users.map((u) =>
          u.id === root.id
            ? {
                ...u,
                passwordHash: newHash,
                mustChangePassword: false,
                passwordLastChangedAt: nowIso,
                failedLoginAttempts: 0,
                lockedUntil: null,
              }
            : u
        ),
        rootSecurityState: {
          ...sec,
          mfaEnabled: nextMfaEnabled,
          encryptedTotpSecret: nextEncryptedSecret,
          pendingEncryptedTotpSecret: nextPendingSecret,
          mfaKeyVersion: nextMfaKeyVersion,
          recoveryTokens: tokenCheck.updatedTokens,
          recoveryCodes: nextRecoveryCodes,
          lastUsedTotpStep: nextStep,
          passwordHistoryHashes: pushPasswordHistory(sec.passwordHistoryHashes, root.passwordHash),
        },
      };
      db = revokeUserSessions(db, root.id);
      db = appendRootSecurityEvent(db, root, {
        eventType: mfaWasReset ? 'ROOT_MFA_RESET_AFTER_RECOVERY' : 'ROOT_RECOVERY_COMPLETED',
        outcome: mfaWasReset ? 'ALERT' : 'SUCCESS',
        summary: mfaWasReset
          ? 'Unreadable MFA enrollment cleared after verified recovery OTP; password rotated, all sessions revoked, fresh Authenticator enrollment required.'
          : 'Password recovered; token invalidated and all existing sessions revoked.',
        ipAddress: clientIp,
        deviceInfo: getDeviceInfo(req),
      });
      saveErpStore(db);

      res.setHeader('Set-Cookie', buildClearSessionCookieHeader());
      res.json({
        ok: true,
        mfaResetRequired: mfaWasReset,
        message: mfaWasReset
          ? 'Password reset complete, unreadable MFA cleared, and all prior sessions revoked. Sign in and enroll a fresh Authenticator app immediately.'
          : 'Password reset complete. All prior sessions revoked. Sign in with your new password.',
      });
    });
  }));

  // 7. Profile -> Security & Account Recovery (GET)
  router.get('/root-auth/profile', requireAuth, requireRootOnly, (req: AuthedRequest, res) => {
    const db = getErpStoreSync();
    const root = findSingleRootAccount(db)!;
    res.json({ ok: true, ...buildSafeProfileResponse(db, root, req.authClaims?.sid) });
  });

  // 8. Update Profile, Recovery Hint & Emergency Contact (requires password re-auth)
  router.put('/root-auth/profile', requireAuth, requireRootOnly, (req: AuthedRequest, res) => {
    let db = getErpStoreSync();
    const root = findSingleRootAccount(db)!;
    const currentPassword = String(req.body?.currentPassword || '');
    if (!root.passwordHash || !verifySecret(currentPassword, root.passwordHash)) {
      res.status(401).json({ ok: false, error: 'Current password verification failed.' });
      return;
    }
    const hint = String(req.body?.recoveryHint ?? '').trim();
    const hintCheck = validateRecoveryHint(hint, currentPassword);
    if (!hintCheck.ok) {
      res.status(400).json({ ok: false, error: hintCheck.error });
      return;
    }
    const sec = ensureRootSecurityState(db);
    const nextName = String(req.body?.name || root.name).trim().slice(0, 80);
    const nextRecEmail = req.body?.recoveryEmail !== undefined ? String(req.body.recoveryEmail || '').trim().toLowerCase() : sec.recoveryEmail;
    const nextRecMobile = req.body?.recoveryMobile !== undefined ? String(req.body.recoveryMobile || '').trim() : sec.recoveryMobile;

    db = {
      ...db,
      users: db.users.map((u) => (u.id === root.id ? { ...u, name: nextName } : u)),
      rootSecurityState: {
        ...sec,
        recoveryHint: hint || undefined,
        recoveryEmail: nextRecEmail || undefined,
        recoveryEmailVerified: nextRecEmail === sec.recoveryEmail ? sec.recoveryEmailVerified : false,
        recoveryMobile: nextRecMobile || undefined,
        recoveryMobileVerified: nextRecMobile === sec.recoveryMobile ? sec.recoveryMobileVerified : false,
        emergencyContactName: String(req.body?.emergencyContactName ?? sec.emergencyContactName ?? '').trim().slice(0, 80) || undefined,
        emergencyContactPhone: String(req.body?.emergencyContactPhone ?? sec.emergencyContactPhone ?? '').trim().slice(0, 24) || undefined,
      },
    };
    db = appendRootSecurityEvent(db, root, {
      eventType: 'ROOT_PROFILE_UPDATED',
      outcome: 'SUCCESS',
      summary: 'Updated root profile / recovery contact metadata.',
      ipAddress: resolveTrustedClientIp(req),
      sessionId: req.authClaims?.sid,
      deviceInfo: getDeviceInfo(req),
    });
    saveErpStore(db);
    res.json({ ok: true, message: 'Security profile updated.', ...buildSafeProfileResponse(db, { ...root, name: nextName }, req.authClaims?.sid) });
  });

  // 9. Change Password (Current Pwd + Strength + Last-5 History + Revoke Other Sessions)
  router.post('/root-auth/change-password', requireAuth, requireRootOnly, (req: AuthedRequest, res) => {
    let db = getErpStoreSync();
    const root = findSingleRootAccount(db)!;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (!root.passwordHash || !verifySecret(currentPassword, root.passwordHash)) {
      res.status(401).json({ ok: false, error: 'Current password is incorrect.' });
      return;
    }
    const sec = ensureRootSecurityState(db);
    const check = validateRootStrongPassword(newPassword, root.passwordHash, sec.passwordHistoryHashes);
    if (!check.ok) {
      res.status(400).json({ ok: false, error: check.error });
      return;
    }
    const nowIso = new Date().toISOString();
    const newHash = hashRootPassword(newPassword);
    db = {
      ...db,
      users: db.users.map((u) =>
        u.id === root.id ? { ...u, passwordHash: newHash, mustChangePassword: false, passwordLastChangedAt: nowIso } : u
      ),
      rootSecurityState: {
        ...sec,
        passwordHistoryHashes: pushPasswordHistory(sec.passwordHistoryHashes, root.passwordHash),
      },
    };
    db = revokeUserSessions(db, root.id, req.authClaims?.sid);
    db = appendRootSecurityEvent(db, root, {
      eventType: 'ROOT_PASSWORD_CHANGED',
      outcome: 'SUCCESS',
      summary: 'Root password rotated; all other active sessions revoked.',
      ipAddress: resolveTrustedClientIp(req),
      sessionId: req.authClaims?.sid,
      deviceInfo: getDeviceInfo(req),
    });
    saveErpStore(db);
    res.json({ ok: true, message: 'Password changed and other active sessions revoked.' });
  });

  // 10. Enroll or Replace Authenticator TOTP MFA (Step 1: generate secret + otpauth QR URI)
  // Does NOT overwrite existing active MFA secret or backup codes until Step 2 verifies.
  router.post('/root-auth/mfa/enroll', requireAuth, requireRootOnly, (req: AuthedRequest, res) => {
    const clientIp = resolveTrustedClientIp(req);
    if (!allowRate(`root-mfa-enroll:${req.authUser!.id}`, 8, 15 * 60 * 1000)) {
      res.status(429).json({ ok: false, error: 'Too many MFA enrollment attempts. Please wait 15 minutes.' });
      return;
    }
    let db = getErpStoreSync();
    const root = findSingleRootAccount(db)!;
    const currentPassword = String(req.body?.currentPassword || '');
    if (!root.passwordHash || !verifySecret(currentPassword, root.passwordHash)) {
      res.status(401).json({ ok: false, error: 'Current password verification required to enroll MFA.' });
      return;
    }
    const sec = ensureRootSecurityState(db);
    let nextSec = sec;
    let isReplacement = false;

    if (sec.mfaEnabled && sec.encryptedTotpSecret) {
      isReplacement = true;
      let existingDecryptable = false;
      let existingSecret = '';
      try {
        const mig = migrateMfaSecretToCurrentKey(sec.encryptedTotpSecret);
        existingSecret = decryptMfaSecret(mig.encryptedTotpSecret);
        existingDecryptable = true;
        if (mig.migrated) {
          nextSec = {
            ...nextSec,
            encryptedTotpSecret: mig.encryptedTotpSecret,
            mfaKeyVersion: mig.mfaKeyVersion,
          };
        }
      } catch {
        existingDecryptable = false;
      }

      if (existingDecryptable) {
        const mfaOrBackup = String(req.body?.totpCode || req.body?.mfaOrBackupCode || '').trim();
        const totpCheck = verifyTotpCode(existingSecret, mfaOrBackup, sec.lastUsedTotpStep);
        if (totpCheck.valid) {
          nextSec = { ...nextSec, lastUsedTotpStep: totpCheck.matchedStep };
        } else {
          const recCheck = consumeRecoveryCode(sec.recoveryCodes, mfaOrBackup);
          if (!recCheck.valid) {
            db = appendRootSecurityEvent(db, root, {
              eventType: 'ROOT_MFA_REPLACE_DENIED',
              outcome: 'FAILURE',
              summary: 'Rejected MFA replacement attempt without valid current TOTP or backup recovery code.',
              ipAddress: clientIp,
              sessionId: req.authClaims?.sid,
              deviceInfo: getDeviceInfo(req),
            });
            saveErpStore(db);
            res.status(401).json({
              ok: false,
              error: 'Current 6-digit Authenticator code or unused Backup Recovery Code is required to replace active MFA.',
            });
            return;
          }
          nextSec = { ...nextSec, recoveryCodes: recCheck.updatedCodes };
        }
      } else if (!Boolean(req.body?.confirmReplaceUnreadableMfa)) {
        res.status(409).json({
          ok: false,
          code: 'MFA_KEY_MISMATCH',
          canReplaceUnreadable: true,
          error: 'Stored Authenticator MFA secret cannot be decrypted with the current server key. Confirm replacement to enroll a new Authenticator app.',
        });
        return;
      }
    }

    const secret = generateTotpSecret();
    db = {
      ...db,
      rootSecurityState: { ...nextSec, pendingEncryptedTotpSecret: encryptMfaSecret(secret) },
    };
    db = appendRootSecurityEvent(db, root, {
      eventType: isReplacement ? 'ROOT_MFA_REPLACE_STARTED' : 'ROOT_MFA_ENROLL_STARTED',
      outcome: isReplacement ? 'ALERT' : 'SUCCESS',
      summary: isReplacement
        ? 'Authenticator replacement enrollment started (previous MFA remains unchanged until verified).'
        : 'Authenticator enrollment secret generated (awaiting verification code).',
      ipAddress: clientIp,
      sessionId: req.authClaims?.sid,
      deviceInfo: getDeviceInfo(req),
    });
    saveErpStore(db);
    res.json({
      ok: true,
      isReplacement,
      manualKey: secret,
      otpauthUri: buildOtpAuthUri(root.email || root.id, secret),
      message: isReplacement
        ? 'Scan the new QR code in Google Authenticator / Authy / Microsoft Authenticator, then confirm with the 6-digit code to replace your previous MFA.'
        : 'Scan the QR code in Google Authenticator / Authy / Microsoft Authenticator, then confirm with the 6-digit code.',
    });
  });

  // 11. Confirm Authenticator MFA (Step 2: verify code -> activate MFA + issue 10 fresh backup codes)
  // Invalidates previous MFA credentials, backup recovery codes, and other sessions ONLY after verification succeeds.
  router.post('/root-auth/mfa/confirm', requireAuth, requireRootOnly, (req: AuthedRequest, res) => {
    const clientIp = resolveTrustedClientIp(req);
    if (!allowRate(`root-mfa-confirm:${req.authUser!.id}`, 10, 10 * 60 * 1000)) {
      res.status(429).json({ ok: false, error: 'Too many MFA verification attempts. Please wait 10 minutes.' });
      return;
    }
    let db = getErpStoreSync();
    const root = findSingleRootAccount(db)!;
    const sec = ensureRootSecurityState(db);
    if (!sec.pendingEncryptedTotpSecret) {
      res.status(400).json({ ok: false, error: 'Start MFA enrollment first.' });
      return;
    }
    const code = String(req.body?.code || '').trim();
    let migratedPending: { migrated: boolean; encryptedTotpSecret: string; mfaKeyVersion: string };
    let pendingSecret: string;
    try {
      migratedPending = migrateMfaSecretToCurrentKey(sec.pendingEncryptedTotpSecret);
      pendingSecret = decryptMfaSecret(migratedPending.encryptedTotpSecret);
    } catch {
      res.status(409).json({
        ok: false,
        code: 'MFA_KEY_MISMATCH',
        error: 'Pending MFA setup expired after a server key change. Start MFA enrollment again.',
      });
      return;
    }
    const check = verifyTotpCode(pendingSecret, code);
    if (!check.valid) {
      db = appendRootSecurityEvent(db, root, {
        eventType: 'ROOT_MFA_ENROLL_VERIFY_FAILED',
        outcome: 'FAILURE',
        summary: 'Invalid 6-digit Authenticator verification code during MFA enrollment confirmation.',
        ipAddress: clientIp,
        sessionId: req.authClaims?.sid,
        deviceInfo: getDeviceInfo(req),
      });
      saveErpStore(db);
      res.status(400).json({ ok: false, error: 'Invalid 6-digit Authenticator code. Check device clock and retry.' });
      return;
    }
    const wasAlreadyEnabled = Boolean(sec.mfaEnabled && sec.encryptedTotpSecret);
    const { plainCodes, records } = generateRecoveryCodes(10);
    const nowIso = new Date().toISOString();
    db = {
      ...db,
      rootSecurityState: {
        ...sec,
        mfaEnabled: true,
        encryptedTotpSecret: migratedPending.encryptedTotpSecret,
        pendingEncryptedTotpSecret: undefined,
        mfaKeyVersion: migratedPending.mfaKeyVersion,
        lastUsedTotpStep: check.matchedStep,
        mfaEnrolledAt: nowIso,
        lastMfaVerifiedAt: nowIso,
        recoveryCodes: records,
        usedMfaChallengeIds: [],
        emergencyCodeHash: wasAlreadyEnabled ? undefined : sec.emergencyCodeHash,
        emergencyCodeExpiresAt: wasAlreadyEnabled ? undefined : sec.emergencyCodeExpiresAt,
      },
      activeSessions: (db.activeSessions ?? []).map((s) =>
        s.sid === req.authClaims?.sid ? { ...s, mfaVerified: true } : s
      ),
    };
    if (wasAlreadyEnabled) {
      db = revokeUserSessions(db, root.id, req.authClaims?.sid);
    }
    db = appendRootSecurityEvent(db, root, {
      eventType: wasAlreadyEnabled ? 'ROOT_MFA_REPLACED' : 'ROOT_MFA_ENABLED',
      outcome: wasAlreadyEnabled ? 'ALERT' : 'SUCCESS',
      summary: wasAlreadyEnabled
        ? 'Authenticator MFA replaced; previous MFA secret, backup recovery codes, and other active sessions invalidated. 10 new codes issued.'
        : 'TOTP Authenticator MFA enabled and 10 single-use backup recovery codes issued.',
      ipAddress: clientIp,
      sessionId: req.authClaims?.sid,
      deviceInfo: getDeviceInfo(req),
    });
    saveErpStore(db);
    res.json({
      ok: true,
      replaced: wasAlreadyEnabled,
      recoveryCodes: plainCodes,
      message: wasAlreadyEnabled
        ? 'Authenticator MFA replaced! Previous MFA credentials and backup codes are invalidated, and other sessions were revoked. Save your 10 new backup codes securely.'
        : 'MFA enabled! Save these 10 single-use backup recovery codes securely — they will not be shown again.',
    });
  });

  // 12. Regenerate Backup Recovery Codes (requires password + live TOTP)
  router.post('/root-auth/mfa/regenerate-codes', requireAuth, requireRootOnly, (req: AuthedRequest, res) => {
    let db = getErpStoreSync();
    const root = findSingleRootAccount(db)!;
    const sec = ensureRootSecurityState(db);
    if (!root.passwordHash || !verifySecret(String(req.body?.currentPassword || ''), root.passwordHash)) {
      res.status(401).json({ ok: false, error: 'Current password is incorrect.' });
      return;
    }
    if (!sec.mfaEnabled || !sec.encryptedTotpSecret) {
      res.status(400).json({ ok: false, error: 'Enable MFA before regenerating backup codes.' });
      return;
    }
    let totpSecret: string;
    let nextEncrypted = sec.encryptedTotpSecret;
    let nextKeyVersion = sec.mfaKeyVersion;
    try {
      const mig = migrateMfaSecretToCurrentKey(sec.encryptedTotpSecret);
      totpSecret = decryptMfaSecret(mig.encryptedTotpSecret);
      if (mig.migrated) {
        nextEncrypted = mig.encryptedTotpSecret;
        nextKeyVersion = mig.mfaKeyVersion;
      }
    } catch (err) {
      res.status(409).json({
        ok: false,
        code: 'MFA_KEY_MISMATCH',
        error: err instanceof Error ? err.message : 'MFA secret decryption failed.',
      });
      return;
    }
    const check = verifyTotpCode(totpSecret, String(req.body?.totpCode || ''), sec.lastUsedTotpStep);
    if (!check.valid) {
      res.status(401).json({ ok: false, error: 'Valid 6-digit Authenticator code is required.' });
      return;
    }
    const { plainCodes, records } = generateRecoveryCodes(10);
    db = {
      ...db,
      rootSecurityState: {
        ...sec,
        encryptedTotpSecret: nextEncrypted,
        mfaKeyVersion: nextKeyVersion,
        recoveryCodes: records,
        lastUsedTotpStep: check.matchedStep,
      },
    };
    db = appendRootSecurityEvent(db, root, {
      eventType: 'ROOT_RECOVERY_CODES_REGENERATED',
      outcome: 'ALERT',
      summary: 'Previous backup recovery codes invalidated; 10 fresh codes issued.',
      ipAddress: resolveTrustedClientIp(req),
      sessionId: req.authClaims?.sid,
    });
    saveErpStore(db);
    res.json({ ok: true, recoveryCodes: plainCodes, message: '10 fresh backup recovery codes generated.' });
  });

  // 13. Disable MFA (requires current password + live TOTP + reason >= 8 chars)
  router.post('/root-auth/mfa/disable', requireAuth, requireRootOnly, (req: AuthedRequest, res) => {
    let db = getErpStoreSync();
    const root = findSingleRootAccount(db)!;
    const sec = ensureRootSecurityState(db);
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 8) {
      res.status(400).json({ ok: false, error: 'Provide a documented reason (min 8 characters) to disable MFA.' });
      return;
    }
    if (!root.passwordHash || !verifySecret(String(req.body?.currentPassword || ''), root.passwordHash)) {
      res.status(401).json({ ok: false, error: 'Current password is incorrect.' });
      return;
    }
    if (sec.mfaEnabled && sec.encryptedTotpSecret) {
      let totpSecret: string;
      try {
        const mig = migrateMfaSecretToCurrentKey(sec.encryptedTotpSecret);
        totpSecret = decryptMfaSecret(mig.encryptedTotpSecret);
      } catch (err) {
        res.status(409).json({
          ok: false,
          code: 'MFA_KEY_MISMATCH',
          error: err instanceof Error ? err.message : 'MFA secret decryption failed.',
        });
        return;
      }
      const check = verifyTotpCode(totpSecret, String(req.body?.totpCode || ''), sec.lastUsedTotpStep);
      if (!check.valid) {
        res.status(401).json({ ok: false, error: 'Valid 6-digit Authenticator code is required.' });
        return;
      }
    }
    db = {
      ...db,
      rootSecurityState: {
        ...sec,
        mfaEnabled: false,
        encryptedTotpSecret: undefined,
        recoveryCodes: [],
      },
    };
    db = appendRootSecurityEvent(db, root, {
      eventType: 'ROOT_MFA_DISABLED',
      outcome: 'ALERT',
      summary: `MFA disabled by root owner. Reason: ${reason}`,
      ipAddress: resolveTrustedClientIp(req),
      sessionId: req.authClaims?.sid,
    });
    saveErpStore(db);
    res.json({ ok: true, message: 'MFA disabled. Re-enroll Authenticator MFA immediately.' });
  });

  // 14. Revoke Individual / Other / All Sessions
  router.post('/root-auth/sessions/revoke', requireAuth, requireRootOnly, (req: AuthedRequest, res) => {
    let db = getErpStoreSync();
    const root = findSingleRootAccount(db)!;
    const targetSid = String(req.body?.sid || '').trim();
    const revokeAll = Boolean(req.body?.revokeAll);
    const revokeAllOthers = Boolean(req.body?.revokeAllOthers);

    if (revokeAll) {
      db = revokeUserSessions(db, root.id);
      res.setHeader('Set-Cookie', buildClearSessionCookieHeader());
    } else if (revokeAllOthers) {
      db = revokeUserSessions(db, root.id, req.authClaims?.sid);
    } else if (targetSid) {
      const nowIso = new Date().toISOString();
      db = {
        ...db,
        revokedSessionIds: [targetSid, ...(db.revokedSessionIds ?? [])].slice(0, 1000),
        activeSessions: (db.activeSessions ?? []).map((s) =>
          s.sid === targetSid && s.userId === root.id ? { ...s, revokedAt: nowIso } : s
        ),
      };
    } else {
      res.status(400).json({ ok: false, error: 'Specify sid, revokeAllOthers, or revokeAll.' });
      return;
    }

    db = appendRootSecurityEvent(db, root, {
      eventType: 'ROOT_SESSION_REVOKED',
      outcome: 'SUCCESS',
      summary: revokeAll ? 'All root sessions revoked.' : revokeAllOthers ? 'All other root sessions revoked.' : `Session ${targetSid} revoked.`,
      ipAddress: resolveTrustedClientIp(req),
      sessionId: req.authClaims?.sid,
    });
    saveErpStore(db);
    res.json({ ok: true, message: 'Session(s) revoked.', ...buildSafeProfileResponse(db, root, req.authClaims?.sid) });
  });

  // 15. Issue Short-Lived Single-Use Emergency Access Code (replaces predictable daily root password)
  router.post('/root-auth/emergency-access/issue', requireAuth, requireRootOnly, (req: AuthedRequest, res) => {
    let db = getErpStoreSync();
    const root = findSingleRootAccount(db)!;
    const sec = ensureRootSecurityState(db);
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 8) {
      res.status(400).json({ ok: false, error: 'Provide an emergency access reason (min 8 characters).' });
      return;
    }
    if (!root.passwordHash || !verifySecret(String(req.body?.currentPassword || ''), root.passwordHash)) {
      res.status(401).json({ ok: false, error: 'Current password is required.' });
      return;
    }
    let nextLastStep = sec.lastUsedTotpStep;
    let nextEncrypted = sec.encryptedTotpSecret;
    let nextKeyVersion = sec.mfaKeyVersion;
    if (sec.mfaEnabled && sec.encryptedTotpSecret) {
      let totpSecret: string;
      try {
        const mig = migrateMfaSecretToCurrentKey(sec.encryptedTotpSecret);
        totpSecret = decryptMfaSecret(mig.encryptedTotpSecret);
        if (mig.migrated) {
          nextEncrypted = mig.encryptedTotpSecret;
          nextKeyVersion = mig.mfaKeyVersion;
        }
      } catch (err) {
        res.status(409).json({
          ok: false,
          code: 'MFA_KEY_MISMATCH',
          error: err instanceof Error ? err.message : 'MFA secret decryption failed.',
        });
        return;
      }
      const check = verifyTotpCode(totpSecret, String(req.body?.totpCode || ''), sec.lastUsedTotpStep);
      if (!check.valid) {
        res.status(401).json({ ok: false, error: 'Valid Authenticator code required to issue emergency access.' });
        return;
      }
      nextLastStep = check.matchedStep;
    }
    const { plainCode, hash, expiresAt } = issueEmergencyAccessCode();
    db = {
      ...db,
      rootSecurityState: {
        ...sec,
        encryptedTotpSecret: nextEncrypted,
        mfaKeyVersion: nextKeyVersion,
        lastUsedTotpStep: nextLastStep,
        emergencyCodeHash: hash,
        emergencyCodeExpiresAt: expiresAt,
        emergencyCodeUsedAt: undefined,
      },
    };
    db = appendRootSecurityEvent(db, root, {
      eventType: 'ROOT_EMERGENCY_CODE_ISSUED',
      outcome: 'ALERT',
      summary: `Single-use 15-minute emergency access code issued. Reason: ${reason}`,
      ipAddress: resolveTrustedClientIp(req),
      sessionId: req.authClaims?.sid,
    });
    saveErpStore(db);
    res.json({
      ok: true,
      emergencyCode: plainCode,
      expiresAt,
      message: 'Emergency code expires in 15 minutes and works exactly once. Store offline securely.',
    });
  });
}
