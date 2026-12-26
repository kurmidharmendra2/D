import crypto from 'node:crypto';
import type {
  ErpDatabaseState,
  ErpUser,
  RootRecoveryCodeRecord,
  RootRecoveryTokenRecord,
  RootSecurityEvent,
  RootSecurityProfileState,
} from '../src/types/erp.ts';
import { loadAndValidateEnv } from './envConfig.ts';
import { appendServerAudit, hashSecret, makeId, verifySecret } from './erpStore.ts';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_PERIOD_SEC = 30;
const TOTP_DIGITS = 6;
const RECOVERY_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RECOVERY_MAX_ATTEMPTS = 5;
const PASSWORD_HISTORY_KEEP = 5;
const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const EMERGENCY_CODE_TTL_MS = 15 * 60 * 1000; // 15 minutes

// ---------------- AES-256-GCM Secret Encryption (Server-Only) ----------------
export class MfaSecretUnavailableError extends Error {
  constructor(
    message = 'Stored Authenticator MFA secret cannot be decrypted with the current server key. Re-enroll MFA after updating SESSION_SECRET.'
  ) {
    super(message);
    this.name = 'MfaSecretUnavailableError';
  }
}

function deriveMfaKeyFromSecret(secret: string): Buffer {
  return crypto.createHash('sha256').update(`dharmendra-root-mfa-v1:${secret}`).digest();
}

function deriveMfaKey(): Buffer {
  const cfg = loadAndValidateEnv();
  return deriveMfaKeyFromSecret(cfg.sessionSecret);
}

export interface DecryptedMfaSecretResult {
  secret: string;
  keyVersion: string;
  usedLegacyFormat: boolean;
  usedPreviousKey: boolean;
}

export function encryptMfaSecret(plain: string): string {
  const cfg = loadAndValidateEnv();
  const keyVersion = (cfg.sessionKeyVersion || 'v1').replace(/:/g, '_');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveMfaKeyFromSecret(cfg.sessionSecret), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${keyVersion}:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptMfaSecretWithMeta(encoded: string): DecryptedMfaSecretResult {
  const raw = String(encoded || '');
  const parts = raw.split(':');
  let keyVersion = 'legacy';
  let usedLegacyFormat = false;
  let ivHex: string;
  let tagHex: string;
  let encHex: string;

  if (parts.length === 4) {
    [keyVersion, ivHex, tagHex, encHex] = parts;
  } else if (parts.length === 3) {
    usedLegacyFormat = true;
    [ivHex, tagHex, encHex] = parts;
  } else {
    throw new MfaSecretUnavailableError('Invalid encrypted MFA secret payload.');
  }

  const cfg = loadAndValidateEnv();
  const candidates = [
    { secret: cfg.sessionSecret, isPrevious: false },
    ...cfg.previousSessionSecrets.map((secret) => ({ secret, isPrevious: true })),
  ];

  for (const candidate of candidates) {
    try {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        deriveMfaKeyFromSecret(candidate.secret),
        Buffer.from(ivHex, 'hex')
      );
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
      const secret = Buffer.concat([
        decipher.update(Buffer.from(encHex, 'hex')),
        decipher.final(),
      ]).toString('utf8');
      return {
        secret,
        keyVersion,
        usedLegacyFormat,
        usedPreviousKey: candidate.isPrevious,
      };
    } catch {
      // Try next candidate secret during key rotation
    }
  }
  throw new MfaSecretUnavailableError();
}

export function decryptMfaSecret(encoded: string): string {
  return decryptMfaSecretWithMeta(encoded).secret;
}

/**
 * Re-encrypts an MFA secret decrypted via legacy format or previous key
 * under the current persistent SESSION_SECRET + SESSION_KEY_VERSION,
 * verifying round-trip decryption before returning.
 */
export function migrateMfaSecretToCurrentKey(encoded: string): {
  migrated: boolean;
  encryptedTotpSecret: string;
  mfaKeyVersion: string;
} {
  const cfg = loadAndValidateEnv();
  const currentVersion = (cfg.sessionKeyVersion || 'v1').replace(/:/g, '_');
  const dec = decryptMfaSecretWithMeta(encoded);
  if (!dec.usedLegacyFormat && !dec.usedPreviousKey && dec.keyVersion === currentVersion) {
    return {
      migrated: false,
      encryptedTotpSecret: encoded,
      mfaKeyVersion: currentVersion,
    };
  }
  const reEncrypted = encryptMfaSecret(dec.secret);
  const verified = decryptMfaSecret(reEncrypted);
  if (verified !== dec.secret) {
    throw new Error('MFA secret re-encryption verification failed; migration aborted.');
  }
  return {
    migrated: true,
    encryptedTotpSecret: reEncrypted,
    mfaKeyVersion: currentVersion,
  };
}

// ---------------- RFC 4648 Base32 & RFC 6238 TOTP ----------------
export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(str: string): Buffer {
  const cleaned = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function computeTotpCode(base32Secret: string, epochMs = Date.now()): string {
  const counter = Math.floor(epochMs / 1000 / TOTP_PERIOD_SEC);
  const key = base32Decode(base32Secret);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

export function verifyTotpCode(
  base32Secret: string,
  submittedCode: string,
  lastUsedStep?: number,
  epochMs = Date.now()
): { valid: boolean; matchedStep?: number; replayed?: boolean } {
  const clean = String(submittedCode || '').replace(/\D/g, '');
  if (clean.length !== TOTP_DIGITS) return { valid: false };
  const currentStep = Math.floor(epochMs / 1000 / TOTP_PERIOD_SEC);
  for (const offset of [-1, 0, 1]) {
    const step = currentStep + offset;
    const expected = computeTotpCode(base32Secret, step * TOTP_PERIOD_SEC * 1000);
    const a = Buffer.from(clean);
    const b = Buffer.from(expected);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      if (typeof lastUsedStep === 'number' && step <= lastUsedStep) {
        return { valid: false, replayed: true };
      }
      return { valid: true, matchedStep: step };
    }
  }
  return { valid: false };
}

export function buildOtpAuthUri(accountLabel: string, base32Secret: string, issuer = 'Dharmendra.ai Studio ERP'): string {
  const encIssuer = encodeURIComponent(issuer);
  const encLabel = encodeURIComponent(`${issuer}:${accountLabel}`);
  return `otpauth://totp/${encLabel}?secret=${encodeURIComponent(base32Secret)}&issuer=${encIssuer}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_PERIOD_SEC}`;
}

// ---------------- Hashed Recovery Codes & Tokens ----------------
function sha256Salted(raw: string, purpose: string, secret?: string): string {
  const key = secret ?? loadAndValidateEnv().sessionSecret;
  return crypto
    .createHmac('sha256', key)
    .update(`${purpose}:${raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')}`)
    .digest('hex');
}

function sha256SaltedCandidates(raw: string, purpose: string): string[] {
  const cfg = loadAndValidateEnv();
  const keys = [cfg.sessionSecret, ...cfg.previousSessionSecrets];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const key of keys) {
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(sha256Salted(raw, purpose, key));
  }
  return out;
}

export function generateRecoveryCodes(count = 10): { plainCodes: string[]; records: RootRecoveryCodeRecord[] } {
  const nowIso = new Date().toISOString();
  const plainCodes: string[] = [];
  const records: RootRecoveryCodeRecord[] = [];
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < count; i++) {
    const seg = () =>
      Array.from({ length: 4 }, () => chars[crypto.randomInt(0, chars.length)]).join('');
    const plain = `${seg()}-${seg()}-${seg()}`;
    plainCodes.push(plain);
    records.push({
      id: makeId('rrc'),
      codeHash: sha256Salted(plain, 'recovery-code'),
      createdAt: nowIso,
    });
  }
  return { plainCodes, records };
}

export function consumeRecoveryCode(
  codes: RootRecoveryCodeRecord[],
  submittedCode: string
): { valid: boolean; updatedCodes: RootRecoveryCodeRecord[] } {
  const clean = String(submittedCode || '').trim();
  if (clean.length < 8) return { valid: false, updatedCodes: codes };
  const targetBuffers = sha256SaltedCandidates(clean, 'recovery-code').map((h) => Buffer.from(h, 'hex'));
  let matchedIdx = -1;
  for (let i = 0; i < codes.length; i++) {
    if (codes[i].usedAt) continue;
    const cBuf = Buffer.from(codes[i].codeHash, 'hex');
    for (const tBuf of targetBuffers) {
      if (tBuf.length === cBuf.length && crypto.timingSafeEqual(tBuf, cBuf)) {
        matchedIdx = i;
        break;
      }
    }
    if (matchedIdx !== -1) break;
  }
  if (matchedIdx === -1) return { valid: false, updatedCodes: codes };
  const nowIso = new Date().toISOString();
  return {
    valid: true,
    updatedCodes: codes.map((c, idx) => (idx === matchedIdx ? { ...c, usedAt: nowIso } : c)),
  };
}

export function hashRecoveryToken(rawToken: string): string {
  return sha256Salted(rawToken, 'recovery-otp');
}

export function createRootRecoveryToken(params: {
  channel: RootRecoveryTokenRecord['channel'];
  requestedIp?: string;
}): { plainOtp: string; tokenRecord: RootRecoveryTokenRecord } {
  const plainOtp = String(crypto.randomInt(100000, 1000000));
  const nowMs = Date.now();
  const tokenRecord: RootRecoveryTokenRecord = {
    id: makeId('rrt'),
    channel: params.channel,
    tokenHash: hashRecoveryToken(plainOtp),
    attempts: 0,
    maxAttempts: RECOVERY_MAX_ATTEMPTS,
    expiresAt: new Date(nowMs + RECOVERY_TOKEN_TTL_MS).toISOString(),
    requestedIp: params.requestedIp,
    createdAt: new Date(nowMs).toISOString(),
  };
  return { plainOtp, tokenRecord };
}

export function verifyRootRecoveryToken(
  tokens: RootRecoveryTokenRecord[],
  submittedOtp: string
): { valid: boolean; reason?: string; updatedTokens: RootRecoveryTokenRecord[]; matchedTokenId?: string } {
  const nowMs = Date.now();
  const active = tokens.filter((t) => !t.usedAt);
  if (active.length === 0) {
    return { valid: false, reason: 'No active recovery token found. Request a new code.', updatedTokens: tokens };
  }
  const latest = active[0];
  if (Date.parse(latest.expiresAt) <= nowMs) {
    return { valid: false, reason: 'Recovery token has expired. Request a new code.', updatedTokens: tokens };
  }
  if (latest.attempts >= latest.maxAttempts) {
    return { valid: false, reason: 'Maximum verification attempts exceeded. Request a new code.', updatedTokens: tokens };
  }
  const b = Buffer.from(latest.tokenHash, 'hex');
  const candidates = sha256SaltedCandidates(submittedOtp, 'recovery-otp');
  const ok = candidates.some((h) => {
    const a = Buffer.from(h, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
  if (!ok) {
    return {
      valid: false,
      reason: `Invalid verification code. ${Math.max(0, latest.maxAttempts - latest.attempts - 1)} attempt(s) left.`,
      updatedTokens: tokens.map((t) => (t.id === latest.id ? { ...t, attempts: t.attempts + 1 } : t)),
    };
  }
  const usedIso = new Date(nowMs).toISOString();
  return {
    valid: true,
    matchedTokenId: latest.id,
    updatedTokens: tokens.map((t) => (t.id === latest.id ? { ...t, usedAt: usedIso } : t)),
  };
}

// ---------------- Signed Short-Lived MFA Challenge Token ----------------
export function signMfaChallengeToken(params: { uid: string; orgId: string; ip?: string }): string {
  const cfg = loadAndValidateEnv();
  const payload = {
    jti: crypto.randomUUID(),
    purpose: 'ROOT_MFA_CHALLENGE',
    uid: params.uid,
    orgId: params.orgId,
    ip: params.ip || '',
    exp: Date.now() + MFA_CHALLENGE_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', cfg.sessionSecret).update(`mfa-chal:${encoded}`).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyMfaChallengeToken(token: string): { jti: string; uid: string; orgId: string } | null {
  try {
    const cfg = loadAndValidateEnv();
    const parts = String(token || '').split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const a = Buffer.from(sig);
    const candidateKeys = [cfg.sessionSecret, ...cfg.previousSessionSecrets];
    const sigValid = candidateKeys.some((key) => {
      if (!key) return false;
      const expected = crypto.createHmac('sha256', key).update(`mfa-chal:${encoded}`).digest('base64url');
      const b = Buffer.from(expected);
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    });
    if (!sigValid) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      jti?: string;
      purpose?: string;
      uid?: string;
      orgId?: string;
      exp?: number;
    };
    if (parsed.purpose !== 'ROOT_MFA_CHALLENGE' || !parsed.uid || !parsed.jti || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return { jti: parsed.jti, uid: parsed.uid, orgId: parsed.orgId || 'ORG-DEMO' };
  } catch {
    return null;
  }
}

// ---------------- Strong Password Policy & History Protection ----------------
export function validateRootStrongPassword(password: string, currentPasswordHash?: string, historyHashes: string[] = []): {
  ok: boolean;
  score: number;
  error?: string;
} {
  const pwd = String(password || '');
  let score = 0;
  if (pwd.length >= 12) score += 25;
  if (/[A-Z]/.test(pwd)) score += 20;
  if (/[a-z]/.test(pwd)) score += 15;
  if (/\d/.test(pwd)) score += 20;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 20;

  if (pwd.length < 12) {
    return { ok: false, score, error: 'Root password must be at least 12 characters long.' };
  }
  if (!/[A-Z]/.test(pwd) || !/[a-z]/.test(pwd) || !/\d/.test(pwd) || !/[^A-Za-z0-9]/.test(pwd)) {
    return {
      ok: false,
      score,
      error: 'Root password must include uppercase, lowercase, a number, and a special character.',
    };
  }
  const lower = pwd.toLowerCase();
  if (['password', 'admin123', '123456', 'qwerty', 'dharmendra'].some((bad) => lower.includes(bad))) {
    return { ok: false, score: Math.min(score, 40), error: 'Avoid predictable words or common password patterns.' };
  }
  if (currentPasswordHash && verifySecret(pwd, currentPasswordHash)) {
    return { ok: false, score, error: 'New password cannot match your current password.' };
  }
  for (const prevHash of historyHashes.slice(0, PASSWORD_HISTORY_KEEP)) {
    if (prevHash && verifySecret(pwd, prevHash)) {
      return { ok: false, score, error: `New password cannot reuse any of your last ${PASSWORD_HISTORY_KEEP} passwords.` };
    }
  }
  return { ok: true, score: Math.min(100, score) };
}

export function pushPasswordHistory(existing: string[], oldHash?: string): string[] {
  if (!oldHash) return existing.slice(0, PASSWORD_HISTORY_KEEP);
  return [oldHash, ...existing.filter((h) => h !== oldHash)].slice(0, PASSWORD_HISTORY_KEEP);
}

// ---------------- Hint Sanitizer (Blocks Storing Secrets in Hints) ----------------
export function validateRecoveryHint(hint: string, userPassword?: string): { ok: boolean; error?: string } {
  const clean = hint.trim();
  if (!clean) return { ok: true };
  if (clean.length > 160) return { ok: false, error: 'Recovery hint must be 160 characters or fewer.' };
  if (userPassword && clean.toLowerCase().includes(userPassword.toLowerCase())) {
    return { ok: false, error: 'Recovery hint must never contain your password.' };
  }
  if (/\b\d{6}\b/.test(clean) || /otp|password\s*[:=]|secret\s*[:=]|bearer\s+/i.test(clean)) {
    return { ok: false, error: 'Recovery hint must not contain passwords, OTPs, or authentication secrets.' };
  }
  return { ok: true };
}

// ---------------- Emergency Short-Lived Single-Use Access Code ----------------
export function issueEmergencyAccessCode(): { plainCode: string; hash: string; expiresAt: string } {
  const plainCode = `EMG-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  return {
    plainCode,
    hash: sha256Salted(plainCode, 'emergency-access'),
    expiresAt: new Date(Date.now() + EMERGENCY_CODE_TTL_MS).toISOString(),
  };
}

export function verifyEmergencyAccessCode(
  state: RootSecurityProfileState | undefined,
  submittedCode: string
): boolean {
  if (!state?.emergencyCodeHash || !state.emergencyCodeExpiresAt || state.emergencyCodeUsedAt) return false;
  if (Date.parse(state.emergencyCodeExpiresAt) <= Date.now()) return false;
  const b = Buffer.from(state.emergencyCodeHash, 'hex');
  return sha256SaltedCandidates(submittedCode, 'emergency-access').some((hash) => {
    const a = Buffer.from(hash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

// ---------------- State Helpers & Immutable Event Logging ----------------
export function ensureRootSecurityState(db: ErpDatabaseState): RootSecurityProfileState {
  const existing = db.rootSecurityState;
  if (existing && typeof existing === 'object') {
    return {
      bootstrapCompleted: Boolean(existing.bootstrapCompleted),
      bootstrapSource: existing.bootstrapSource,
      bootstrapCompletedAt: existing.bootstrapCompletedAt,
      mfaEnabled: Boolean(existing.mfaEnabled),
      encryptedTotpSecret: existing.encryptedTotpSecret,
      pendingEncryptedTotpSecret: existing.pendingEncryptedTotpSecret,
      mfaKeyVersion: existing.mfaKeyVersion,
      lastUsedTotpStep: existing.lastUsedTotpStep,
      mfaEnrolledAt: existing.mfaEnrolledAt,
      lastMfaVerifiedAt: existing.lastMfaVerifiedAt,
      recoveryCodes: Array.isArray(existing.recoveryCodes) ? existing.recoveryCodes : [],
      recoveryTokens: Array.isArray(existing.recoveryTokens) ? existing.recoveryTokens : [],
      passwordHistoryHashes: Array.isArray(existing.passwordHistoryHashes) ? existing.passwordHistoryHashes : [],
      recoveryHint: existing.recoveryHint,
      recoveryEmail: existing.recoveryEmail,
      recoveryEmailVerified: Boolean(existing.recoveryEmailVerified),
      recoveryMobile: existing.recoveryMobile,
      recoveryMobileVerified: Boolean(existing.recoveryMobileVerified),
      emergencyContactName: existing.emergencyContactName,
      emergencyContactPhone: existing.emergencyContactPhone,
      emergencyCodeHash: existing.emergencyCodeHash,
      emergencyCodeExpiresAt: existing.emergencyCodeExpiresAt,
      emergencyCodeUsedAt: existing.emergencyCodeUsedAt,
      usedMfaChallengeIds: Array.isArray(existing.usedMfaChallengeIds) ? existing.usedMfaChallengeIds : [],
    };
  }
  return {
    bootstrapCompleted: false,
    mfaEnabled: false,
    recoveryCodes: [],
    recoveryTokens: [],
    passwordHistoryHashes: [],
    recoveryEmailVerified: false,
    recoveryMobileVerified: false,
    usedMfaChallengeIds: [],
  };
}

export function findSingleRootAccount(db: ErpDatabaseState): ErpUser | undefined {
  return db.users.find((u) => u.isSuperDeveloper && u.roleTemplate === 'SUPER_SUPER_DEVELOPER');
}

export function appendRootSecurityEvent(
  db: ErpDatabaseState,
  actor: Pick<ErpUser, 'id' | 'name' | 'roleTitle' | 'organisation_id'>,
  params: {
    eventType: string;
    outcome: RootSecurityEvent['outcome'];
    summary: string;
    ipAddress?: string;
    sessionId?: string;
    deviceInfo?: string;
  }
): ErpDatabaseState {
  const evt: RootSecurityEvent = {
    id: makeId('rse'),
    userId: actor.id,
    organisation_id: actor.organisation_id,
    eventType: params.eventType,
    outcome: params.outcome,
    summary: params.summary,
    ipAddress: params.ipAddress,
    sessionId: params.sessionId,
    deviceInfo: params.deviceInfo?.slice(0, 140),
    serverTimestamp: new Date().toISOString(),
  };
  const nextEvents = [evt, ...(db.rootSecurityEvents ?? [])].slice(0, 500);
  const nextAudit = appendServerAudit(db, actor as ErpUser, actor.organisation_id, {
    module: 'Root Auth Security',
    action: params.outcome === 'ALERT' ? 'LOGIN_LOCKOUT' : 'UPDATE',
    recordRef: 'ROOT_DEVELOPER',
    oldValue: params.eventType,
    newValue: `${params.outcome}: ${params.summary}`,
    ipOrDeviceInfo: params.ipAddress,
  });
  return {
    ...db,
    rootSecurityEvents: nextEvents,
    auditLogs: nextAudit,
  };
}

export function hashRootPassword(plain: string): string {
  return hashSecret(plain);
}
