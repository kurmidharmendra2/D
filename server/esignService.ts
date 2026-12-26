import crypto from 'node:crypto';
import { loadAndValidateEnv } from './envConfig.ts';

export type SignatureMeaning =
  | 'REVIEWED'
  | 'APPROVED'
  | 'REJECTED'
  | 'RETURNED_FOR_CORRECTION'
  | 'QA_RELEASED'
  | 'HOLD';

export interface FormalSignaturePayload {
  organisationId: string;
  userId: string;
  userName: string;
  userRole: string;
  recordId: string;
  recordRef: string;
  moduleKey: string;
  documentVersion: string;
  meaning: SignatureMeaning;
  documentSnapshot: unknown;
  reasonForChange?: string;
  mfaVerified?: boolean;
  ipOrDeviceInfo?: string;
}

export interface FormalSignatureProof {
  signatureId: string;
  signingKeyRef: string;
  algorithm: 'HMAC-SHA256';
  documentHashSha256: string;
  signatureDigest: string;
  signedAt: string;
  meaning: SignatureMeaning;
  boundFields: {
    organisationId: string;
    userId: string;
    recordId: string;
    documentVersion: string;
    mfaVerified: boolean;
  };
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  }
  const entries = Object.keys(value as Record<string, unknown>)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`);
  return `{${entries.join(',')}}`;
}

export function computeDocumentHashSha256(snapshot: unknown): string {
  return crypto.createHash('sha256').update(canonicalJson(snapshot)).digest('hex');
}

function getSigningKeyBuffer(): { key: Buffer; ref: string } {
  const cfg = loadAndValidateEnv();
  const key = crypto
    .createHash('sha256')
    .update(`dharmendra-esign-v1:${cfg.signingSecret}`)
    .digest();
  return {
    key,
    ref: cfg.signingKeyReference || 'server-hmac-key-dev',
  };
}

function buildSignatureCanonicalMessage(params: {
  signatureId: string;
  organisationId: string;
  userId: string;
  recordId: string;
  documentVersion: string;
  documentHashSha256: string;
  meaning: SignatureMeaning;
  signedAt: string;
}): string {
  return [
    params.signatureId,
    params.organisationId,
    params.userId,
    params.recordId,
    params.documentVersion,
    params.documentHashSha256,
    params.meaning,
    params.signedAt,
  ].join('|');
}

/**
 * Generates a server-timestamped cryptographic signature bound to organisation,
 * signer identity, transaction ID, document version, SHA-256 document hash, and meaning.
 */
export function createFormalSignatureProof(input: FormalSignaturePayload): FormalSignatureProof {
  const { key, ref } = getSigningKeyBuffer();
  const signatureId = `sig-${crypto.randomUUID()}`;
  const signedAt = new Date().toISOString();
  const documentHashSha256 = computeDocumentHashSha256(input.documentSnapshot);
  const message = buildSignatureCanonicalMessage({
    signatureId,
    organisationId: input.organisationId,
    userId: input.userId,
    recordId: input.recordId,
    documentVersion: input.documentVersion,
    documentHashSha256,
    meaning: input.meaning,
    signedAt,
  });
  const signatureDigest = crypto.createHmac('sha256', key).update(message).digest('hex');
  return {
    signatureId,
    signingKeyRef: ref,
    algorithm: 'HMAC-SHA256',
    documentHashSha256,
    signatureDigest,
    signedAt,
    meaning: input.meaning,
    boundFields: {
      organisationId: input.organisationId,
      userId: input.userId,
      recordId: input.recordId,
      documentVersion: input.documentVersion,
      mfaVerified: Boolean(input.mfaVerified),
    },
  };
}

export interface SignatureVerificationResult {
  valid: boolean;
  documentIntegrityIntact: boolean;
  signatureDigestValid: boolean;
  recomputedHash: string;
  reason: string;
}

/**
 * Verifies cryptographic binding and detects any post-signature modification to the document.
 * If even 1 byte of the document changes after signing, the signature is marked INVALIDATED.
 */
export function verifyFormalSignature(
  proof: FormalSignatureProof,
  currentDocumentSnapshot: unknown
): SignatureVerificationResult {
  const recomputedHash = computeDocumentHashSha256(currentDocumentSnapshot);
  if (recomputedHash !== proof.documentHashSha256) {
    return {
      valid: false,
      documentIntegrityIntact: false,
      signatureDigestValid: false,
      recomputedHash,
      reason: 'Document content changed after signing; previous signature hash binding is INVALIDATED. Re-signing is required.',
    };
  }
  const { key } = getSigningKeyBuffer();
  const message = buildSignatureCanonicalMessage({
    signatureId: proof.signatureId,
    organisationId: proof.boundFields.organisationId,
    userId: proof.boundFields.userId,
    recordId: proof.boundFields.recordId,
    documentVersion: proof.boundFields.documentVersion,
    documentHashSha256: proof.documentHashSha256,
    meaning: proof.meaning,
    signedAt: proof.signedAt,
  });
  const expected = crypto.createHmac('sha256', key).update(message).digest('hex');
  const a = Buffer.from(proof.signatureDigest, 'hex');
  const b = Buffer.from(expected, 'hex');
  const digestOk = a.length === b.length && crypto.timingSafeEqual(a, b);
  return {
    valid: digestOk,
    documentIntegrityIntact: true,
    signatureDigestValid: digestOk,
    recomputedHash,
    reason: digestOk
      ? 'Signature digest and SHA-256 document hash binding verified intact.'
      : 'Cryptographic signature verification failed (key mismatch or tampered metadata).',
  };
}
