// Shared types and helpers for mandatory Password-Verified Electronic Signature (E-Sign)
// Note: Password re-entry verification provides an authenticated, tamper-evident internal
// approval record — it is NOT a certificate-based legal DSC/eSign until integrated with an
// authorized licensed Certifying Authority (CA) eSign provider via the Integration Hub.

export type ESignDecision = 'APPROVE' | 'REJECT' | 'RETURN_FOR_CORRECTION' | 'HOLD';

export interface ESignRecord {
  id: string;
  organisation_id: string;
  moduleKey: string;
  moduleLabel: string;
  recordId: string;
  recordRef: string;
  stage: string;
  decision: ESignDecision;
  verificationMethod: 'PASSWORD_REENTRY' | 'EXTERNAL_DSC_ESIGN';
  verificationStatus: 'VERIFIED' | 'REJECTED_INVALID_CREDENTIAL';
  approverUserId: string;
  approverName: string;
  approverEmpCode: string;
  approverRole: string;
  comments: string;
  documentVersion: string;
  documentHashSha256: string;
  ipAddress: string;
  userAgent: string;
  signedAt: string;
}

export interface ESignVerificationBanner {
  isCertificateBasedLegalDsc: false;
  label: string;
  note: string;
}

export const INTERNAL_ESIGN_NOTICE: ESignVerificationBanner = {
  isCertificateBasedLegalDsc: false,
  label: 'Authenticated Password E-Sign (Internal 21 CFR Part 11 Style)',
  note: 'Verified against your individual server-side account password hash. Not a legally binding certificate-based DSC until linked with a licensed CA eSign service in Integration Hub → Tax & Compliance.',
};

// Evaluates sequential unlocking of GRN Pre-Checklist sections A → B → C → D → E
export interface SequentialGrnStageStatus {
  section: 'A' | 'B' | 'C' | 'D' | 'E';
  unlocked: boolean;
  complete: boolean;
  mandatoryOpenCount: number;
  answeredCount: number;
  totalCount: number;
}

export function evaluateSequentialGrnStages(
  items: Array<{ section: 'A' | 'B' | 'C' | 'D' | 'E'; mandatory: boolean; answer: string }>
): SequentialGrnStageStatus[] {
  const order: Array<'A' | 'B' | 'C' | 'D' | 'E'> = ['A', 'B', 'C', 'D', 'E'];
  let prevCleared = true;
  return order.map((sec) => {
    const secItems = items.filter((i) => i.section === sec);
    const answeredCount = secItems.filter((i) => i.answer === 'YES' || i.answer === 'NO' || i.answer === 'NA').length;
    const mandatoryOpenCount = secItems.filter((i) => i.mandatory && (i.answer === '' || i.answer === 'NO')).length;
    const complete = secItems.length > 0 && mandatoryOpenCount === 0;
    const status: SequentialGrnStageStatus = {
      section: sec,
      unlocked: prevCleared,
      complete,
      mandatoryOpenCount,
      answeredCount,
      totalCount: secItems.length,
    };
    prevCleared = prevCleared && complete;
    return status;
  });
}
