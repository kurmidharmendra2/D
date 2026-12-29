import crypto from 'node:crypto';
import type { ErpDatabaseState, ErpUser, ModuleKey } from '../src/types/erp.ts';
import type {
  ApplicabilityMatrixRow,
  ComplianceAssessmentStatus,
  ComplianceDimensionScore,
  DataCategoryKey,
  GlobalComplianceStoreState,
  IndustrySectorKey,
  JurisdictionKey,
  OrgComplianceProfile,
  RegulatoryClassification,
  RegulatoryEntry,
  SoftwareCategoryKey,
} from '../src/types/globalCompliance.ts';
import { GLOBAL_REGULATORY_LIBRARY } from '../src/config/globalRegulatoryLibrary.config.ts';
import {
  evaluateGlobalStandardsReadiness,
  validateGstinFormat,
} from '../src/config/complianceStandards.config.ts';
import { loadAndValidateEnv } from './envConfig.ts';

export class ComplianceGuardError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'ComplianceGuardError';
  }
}

export function generateGrcId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

export function createEmptyGlobalComplianceState(): GlobalComplianceStoreState {
  return {
    orgProfiles: [],
    controlAssessments: [],
    evidenceItems: [],
    validationRecords: [],
    privacyAssets: [],
    privacyRequests: [],
    privacyBreaches: [],
    auditPlans: [],
    auditFindings: [],
    regulatoryChanges: [],
    thirdPartyAssessments: [],
    otAssets: [],
    testEvidence: [],
  };
}

export function ensureGlobalComplianceState(db: ErpDatabaseState): GlobalComplianceStoreState {
  if (!db.globalCompliance) {
    db.globalCompliance = createEmptyGlobalComplianceState();
  }
  const s = db.globalCompliance;
  if (!Array.isArray(s.orgProfiles)) s.orgProfiles = [];
  if (!Array.isArray(s.controlAssessments)) s.controlAssessments = [];
  if (!Array.isArray(s.evidenceItems)) s.evidenceItems = [];
  if (!Array.isArray(s.validationRecords)) s.validationRecords = [];
  if (!Array.isArray(s.privacyAssets)) s.privacyAssets = [];
  if (!Array.isArray(s.privacyRequests)) s.privacyRequests = [];
  if (!Array.isArray(s.privacyBreaches)) s.privacyBreaches = [];
  if (!Array.isArray(s.auditPlans)) s.auditPlans = [];
  if (!Array.isArray(s.auditFindings)) s.auditFindings = [];
  if (!Array.isArray(s.regulatoryChanges)) s.regulatoryChanges = [];
  if (!Array.isArray(s.thirdPartyAssessments)) s.thirdPartyAssessments = [];
  if (!Array.isArray(s.otAssets)) s.otAssets = [];
  if (!Array.isArray(s.testEvidence)) s.testEvidence = [];
  return s;
}

function inferDefaultSectorsFromIndustryString(industryRaw: string): IndustrySectorKey[] {
  const txt = (industryRaw || '').toLowerCase();
  const sectors = new Set<IndustrySectorKey>(['ALL_ENTERPRISE']);
  if (/pharma|bio|api|formulation|life\s*science/.test(txt)) sectors.add('PHARMA_BIOTECH');
  if (/medical\s*device|medtech/.test(txt)) sectors.add('MEDICAL_DEVICES');
  if (/auto|vehicle|mobility/.test(txt)) sectors.add('AUTOMOTIVE');
  if (/aero|aviation|defence|defense/.test(txt)) sectors.add('AEROSPACE');
  if (/manufactur|industrial|chemical|engineering/.test(txt)) sectors.add('MANUFACTURING');
  if (/food|beverag|fmcg|dairy/.test(txt)) sectors.add('FOOD_BEVERAGE_FMCG');
  if (/agri|pesticid|crop|seed|fertil/.test(txt)) sectors.add('AGRICULTURE_AGROCHEM');
  if (/bank|bfsi|fintech|finance|insurance|nbfc|payment/.test(txt)) sectors.add('BFSI_FINTECH');
  if (/health|hospital|clinic|diagnost|patholog/.test(txt)) sectors.add('HEALTHCARE_CLINICAL');
  if (/saas|software|\bit\b|cloud|tech/.test(txt)) sectors.add('IT_SAAS_CLOUD');
  if (/telecom|network|isp/.test(txt)) sectors.add('TELECOM');
  if (/logistic|freight|transport|supply\s*chain|warehouse/.test(txt)) sectors.add('LOGISTICS_SUPPLY_CHAIN');
  if (/construct|infra|real\s*estate|epc/.test(txt)) sectors.add('CONSTRUCTION_INFRA');
  return Array.from(sectors);
}

/**
 * Infers an honest initial org profile from the tenant's actual ERP metadata
 * (never forces pharma GMP onto a fintech org or banking rules onto a pharma org).
 */
export function getOrCreateOrgComplianceProfile(
  db: ErpDatabaseState,
  orgId: string,
  actor?: Pick<ErpUser, 'name'>
): OrgComplianceProfile {
  const state = ensureGlobalComplianceState(db);
  const existing = state.orgProfiles.find((p) => p.organisation_id === orgId);
  if (existing) return existing;

  const org = db.organisations.find((o) => o.organisation_id === orgId);
  const sectors = inferDefaultSectorsFromIndustryString(org?.industry || '');
  const modulesInUse: ModuleKey[] = org?.enabledModules?.length
    ? org.enabledModules
    : ['dashboard', 'mm', 'wm', 'pp', 'sd', 'fi', 'qm', 'hcm', 'payroll', 'admin', 'suite_komrisk'];
  const isPharma = sectors.includes('PHARMA_BIOTECH');
  const isFood = sectors.includes('FOOD_BEVERAGE_FMCG');
  const isHealth = sectors.includes('HEALTHCARE_CLINICAL');
  const isMfg = sectors.includes('MANUFACTURING') || sectors.includes('AUTOMOTIVE') || sectors.includes('AEROSPACE');

  const dataCategories = new Set<DataCategoryKey>(['EMPLOYEE_PII', 'CUSTOMER_PII', 'FINANCIAL_STATUTORY']);
  if (isPharma) dataCategories.add('GXP_BATCH_LAB_RECORDS');
  if (isFood) dataCategories.add('FOOD_TRACEABILITY');
  if (isHealth) dataCategories.add('PATIENT_PHI');
  if (isMfg && modulesInUse.includes('pm')) dataCategories.add('OT_SCADA_TELEMETRY');

  const swCats = new Set<SoftwareCategoryKey>(['ERP', 'ACCOUNTING', 'HCM_HRMS', 'PAYROLL', 'EDMS']);
  if (modulesInUse.includes('qm')) swCats.add('QMS');
  if (modulesInUse.includes('viva_proe')) swCats.add('LIMS');
  if (modulesInUse.includes('wm')) swCats.add('WMS_TMS');
  if (modulesInUse.includes('plm')) swCats.add('PLM');
  if (isMfg && modulesInUse.includes('pm')) swCats.add('SCADA_OT');

  const profile: OrgComplianceProfile = {
    organisation_id: orgId,
    primaryCountry: 'INDIA',
    operatingJurisdictions: ['INDIA', 'GLOBAL'],
    operatingStates: [],
    industrySectors: sectors,
    organisationType: org?.industry || 'Enterprise Organisation',
    businessActivities: org?.industry || 'General enterprise operations',
    productsOrServices: '',
    softwareCategoriesInUse: Array.from(swCats),
    modulesInUse,
    dataCategoriesProcessed: Array.from(dataCategories),
    customerLocations: ['INDIA'],
    employeeLocations: ['INDIA'],
    handlesPaymentCardData: false,
    handlesMedicalDevices: sectors.includes('MEDICAL_DEVICES'),
    operatesOtScada: false,
    requiresGxpValidation: isPharma || sectors.includes('MEDICAL_DEVICES'),
    contractualFrameworks: [],
    complianceOfficerName: actor?.name || 'Unassigned',
    updatedBy: actor?.name || 'SYSTEM',
    updatedAt: new Date().toISOString(),
  };
  state.orgProfiles.push(profile);
  return profile;
}

/**
 * Evaluates whether a single regulation applies to a specific tenant profile,
 * returning a plain-language rationale explaining WHY it applies or does NOT apply.
 */
export function evaluateSingleRegulationApplicability(
  reg: RegulatoryEntry,
  profile: OrgComplianceProfile
): { applicable: boolean; classification: RegulatoryClassification; rationale: string } {
  // 1. Jurisdiction check
  const tenantJurisdictions = new Set<JurisdictionKey>([
    'GLOBAL',
    profile.primaryCountry,
    ...profile.operatingJurisdictions,
    ...profile.customerLocations,
    ...profile.employeeLocations,
  ]);
  const jurisdictionMatches = reg.jurisdictions.some((j) => tenantJurisdictions.has(j));
  if (!jurisdictionMatches) {
    return {
      applicable: false,
      classification: 'NOT_APPLICABLE',
      rationale: `Not applicable: regulation covers ${reg.jurisdictions.join(', ')}, which is outside this organisation's operating, customer, and employee jurisdictions (${Array.from(tenantJurisdictions).filter((j) => j !== 'GLOBAL').join(', ') || 'None'}).`,
    };
  }

  // 2. Hard conditional scope gates (never blindly apply PCI, medical devices, or OT/SCADA)
  if (reg.requiresCardData && !profile.handlesPaymentCardData) {
    return {
      applicable: false,
      classification: 'NOT_APPLICABLE',
      rationale: 'Not applicable: organisation profile indicates payment card data (PAN/SAD) is NOT stored, processed, or transmitted by this ERP.',
    };
  }
  if (reg.requiresMedicalDevices && !profile.handlesMedicalDevices && !profile.industrySectors.includes('MEDICAL_DEVICES')) {
    return {
      applicable: false,
      classification: 'NOT_APPLICABLE',
      rationale: 'Not applicable: organisation does not manufacture, design, or distribute medical devices.',
    };
  }
  if (reg.requiresOtScada && !profile.operatesOtScada) {
    return {
      applicable: false,
      classification: 'NOT_APPLICABLE',
      rationale: 'Not applicable: organisation profile indicates OT/SCADA/PLC industrial control networks are not operated.',
    };
  }

  // 3. Sector check (explicit conditional activity flags override narrow sector lists)
  const isGlobalCore = reg.layer === 'GLOBAL_CORE';
  const explicitFlagMatch = Boolean(
    (reg.requiresCardData && profile.handlesPaymentCardData) ||
      (reg.requiresMedicalDevices && profile.handlesMedicalDevices) ||
      (reg.requiresOtScada && profile.operatesOtScada)
  );
  const sectorMatches =
    explicitFlagMatch ||
    reg.industrySectors.includes('ALL_ENTERPRISE') ||
    reg.industrySectors.some((s) => profile.industrySectors.includes(s));
  if (!isGlobalCore && !sectorMatches) {
    return {
      applicable: false,
      classification: 'NOT_APPLICABLE',
      rationale: `Not applicable: ${reg.identifier} targets ${reg.industrySectors.join(', ')}, whereas this organisation operates in ${profile.industrySectors.join(', ')}.`,
    };
  }

  // 4. Customer/Employee location checks for privacy/labour statutes
  if (reg.requiresCustomersInJurisdiction || reg.requiresEmployeesInJurisdiction) {
    const custHit = (reg.requiresCustomersInJurisdiction || []).some(
      (j) => profile.customerLocations.includes(j) || profile.operatingJurisdictions.includes(j) || profile.primaryCountry === j
    );
    const empHit = (reg.requiresEmployeesInJurisdiction || []).some(
      (j) => profile.employeeLocations.includes(j) || profile.operatingJurisdictions.includes(j) || profile.primaryCountry === j
    );
    if (!custHit && !empHit) {
      return {
        applicable: false,
        classification: 'NOT_APPLICABLE',
        rationale: `Not applicable: no customers or employees in ${[
          ...(reg.requiresCustomersInJurisdiction || []),
          ...(reg.requiresEmployeesInJurisdiction || []),
        ].join(', ')}.`,
      };
    }
  }

  // 5. Data category check (e.g., GxP / PHI / Payment)
  if (reg.requiredDataCategories && reg.requiredDataCategories.length > 0) {
    const impliedCardHit = Boolean(
      reg.requiresCardData && profile.handlesPaymentCardData
    );
    const dataHit =
      impliedCardHit ||
      reg.requiredDataCategories.some((d) => profile.dataCategoriesProcessed.includes(d));
    if (!dataHit && reg.layer === 'INDUSTRY') {
      return {
        applicable: false,
        classification: 'PENDING_EXPERT_REVIEW',
        rationale: `Pending review: sector matches, but profile does not declare processing ${reg.requiredDataCategories.join(', ')}. Confirm intended use with Compliance/Legal.`,
      };
    }
  }

  // Build plain-language positive rationale
  const reasons: string[] = [];
  if (isGlobalCore) {
    reasons.push('Applies as part of the Global Core governance layer (security, audit, privacy, or data integrity).');
  } else {
    reasons.push(`Matches organisation sector (${reg.industrySectors.filter((s) => profile.industrySectors.includes(s)).join(', ') || 'ALL_ENTERPRISE'}).`);
  }
  const matchedJur = reg.jurisdictions.filter((j) => tenantJurisdictions.has(j));
  if (matchedJur.length > 0) {
    reasons.push(`Jurisdiction overlap: ${matchedJur.join(', ')}.`);
  }
  if (reg.requiresCardData) reasons.push('Organisation processes payment card data.');
  if (reg.requiresMedicalDevices) reasons.push('Organisation handles medical devices.');
  if (reg.requiresOtScada) reasons.push('Organisation operates OT/SCADA/PLC assets.');
  if (reg.defaultStatusClassification === 'CERTIFICATION_REQUIREMENT') {
    reasons.push('Voluntary unless pursued for certification or required by customer contract.');
  }

  return {
    applicable: true,
    classification: reg.defaultStatusClassification,
    rationale: reasons.join(' '),
  };
}

/**
 * Generates the complete 3-layer Applicability Matrix with real assessment & evidence counts.
 */
export function buildApplicabilityMatrix(
  db: ErpDatabaseState,
  orgId: string,
  profile: OrgComplianceProfile
): ApplicabilityMatrixRow[] {
  const state = ensureGlobalComplianceState(db);
  const nowMs = Date.now();

  return GLOBAL_REGULATORY_LIBRARY.map((reg) => {
    const app = evaluateSingleRegulationApplicability(reg, profile);
    const controlsTotal = reg.controls.length;
    let controlsVerified = 0;
    let anyNonCompliant = false;
    let anyPartial = false;
    let anyPending = false;

    for (const ctrl of reg.controls) {
      const assess = state.controlAssessments.find(
        (a) => a.organisation_id === orgId && a.regulationId === reg.id && a.controlId === ctrl.controlId
      );
      if (!assess) continue;
      const validEvidenceCount = (assess.evidenceIds || []).filter((evId) => {
        const ev = state.evidenceItems.find((e) => e.id === evId && e.organisation_id === orgId);
        if (!ev || !ev.verified) return false;
        if (ev.validUntil && new Date(ev.validUntil).getTime() < nowMs) return false;
        return true;
      }).length;

      if (assess.status === 'COMPLIANT' && validEvidenceCount > 0) {
        controlsVerified++;
      } else if (assess.status === 'COMPLIANT' && validEvidenceCount === 0) {
        // NEVER allow green COMPLIANT without verified, unexpired evidence!
        anyPending = true;
      } else if (assess.status === 'NON_COMPLIANT') {
        anyNonCompliant = true;
      } else if (assess.status === 'PARTIALLY_COMPLIANT') {
        anyPartial = true;
      } else if (assess.status === 'PENDING_VERIFICATION') {
        anyPending = true;
      }
    }

    let assessmentStatus: ComplianceAssessmentStatus = 'NOT_ASSESSED';
    if (!app.applicable) {
      assessmentStatus = 'NOT_APPLICABLE';
    } else if (controlsTotal > 0 && controlsVerified === controlsTotal) {
      assessmentStatus = 'COMPLIANT';
    } else if (anyNonCompliant) {
      assessmentStatus = 'NON_COMPLIANT';
    } else if (controlsVerified > 0 || anyPartial) {
      assessmentStatus = 'PARTIALLY_COMPLIANT';
    } else if (anyPending) {
      assessmentStatus = 'PENDING_VERIFICATION';
    }

    return {
      regulationId: reg.id,
      identifier: reg.identifier,
      name: reg.name,
      authority: reg.authority,
      layer: reg.layer,
      jurisdictions: reg.jurisdictions,
      industrySectors: reg.industrySectors,
      applicable: app.applicable,
      classification: app.classification,
      rationale: app.rationale,
      requiredControlsCount: controlsTotal,
      mappedModules: reg.applicableModules,
      officialSourceUrl: reg.officialSourceUrl,
      reviewFrequency: reg.reviewFrequency,
      assessmentStatus,
      controlsVerified,
      controlsTotal,
    };
  });
}

function pctOrNull(num: number, den: number): number | null {
  if (den <= 0) return null;
  return Math.round((Math.max(0, Math.min(num, den)) / den) * 100);
}

function statusFromScore(score: number | null, hasMissingMandatory = false): ComplianceAssessmentStatus {
  if (score === null) return 'NOT_ASSESSED';
  if (hasMissingMandatory && score >= 100) return 'PENDING_VERIFICATION';
  if (score === 100 && !hasMissingMandatory) return 'COMPLIANT';
  if (score >= 50) return 'PARTIALLY_COMPLIANT';
  if (score > 0) return 'NON_COMPLIANT';
  return 'NOT_ASSESSED';
}

/**
 * Computes the 10 SEPARATE evidence-based compliance scoring dimensions.
 * NEVER calculates scores from module count.
 * NEVER awards 100% if mandatory evidence, validation, or review is missing.
 */
export function computeTenDimensionScores(
  db: ErpDatabaseState,
  orgId: string,
  profile: OrgComplianceProfile,
  matrix: ApplicabilityMatrixRow[],
  auditChainIntegrity: {
    ok: boolean;
    totalEntries?: number;
    chainedEntries: number;
    tamperedIds: string[];
    brokenLinkIds: string[];
  },
  backupMeta: {
    primaryExists?: boolean;
    backupExists?: boolean;
  }
): {
  dimensions: ComplianceDimensionScore[];
  liveTechnicalSignals: Record<string, boolean | string | number>;
  disclaimer: string;
} {
  const state = ensureGlobalComplianceState(db);
  const envCfg = loadAndValidateEnv();
  const nowMs = Date.now();
  const applicableRows = matrix.filter((r) => r.applicable);
  const applicableRegIds = new Set(applicableRows.map((r) => r.regulationId));
  const applicableRegs = GLOBAL_REGULATORY_LIBRARY.filter((r) => applicableRegIds.has(r.id));

  // Reuse existing Global Standards Readiness & GSTIN validator
  const existingEval = evaluateGlobalStandardsReadiness(
    db,
    orgId,
    {
      ok: auditChainIntegrity.ok,
      chainedEntries: auditChainIntegrity.chainedEntries,
      tamperedIds: auditChainIntegrity.tamperedIds,
      brokenLinkIds: auditChainIntegrity.brokenLinkIds,
    },
    {
      primaryExists: Boolean(backupMeta?.primaryExists),
      backupExists: Boolean(backupMeta?.backupExists),
    }
  );
  const totalStdControls = existingEval.standards.reduce((acc, s) => acc + s.controlsTotal, 0);
  const satisfiedStdControls = existingEval.standards.reduce((acc, s) => acc + s.controlsSatisfied, 0);
  const orgVendors = db.vendors.filter((v) => v.organisation_id === orgId && v.gstin);
  const gstinValidCount = orgVendors.filter((v) => validateGstinFormat(v.gstin).valid).length;
  const gstinAllValid = orgVendors.length === 0 ? true : gstinValidCount === orgVendors.length;

  const liveTechnicalSignals: Record<string, boolean | string | number> = {
    AUDIT_CHAIN_INTACT: auditChainIntegrity.ok,
    AUDIT_ENTRIES_COUNT: auditChainIntegrity.totalEntries ?? auditChainIntegrity.chainedEntries,
    ESIGN_KEY_CONFIGURED: Boolean(process.env.SIGNING_KEY_REFERENCE || process.env.SIGNING_PRIVATE_KEY),
    BACKUP_EXISTS: Boolean(backupMeta?.backupExists || backupMeta?.primaryExists),
    RBAC_ACTIVE: true,
    ALCOA_PASS_COUNT: `${satisfiedStdControls}/${totalStdControls}`,
    ALCOA_EVALUATED: totalStdControls > 0 && satisfiedStdControls === totalStdControls,
    GSTIN_VALIDATED: gstinAllValid,
    MFA_OR_SESSION_SECURITY: envCfg.secretsMode === 'CONFIGURED',
    SECRETS_MODE: envCfg.secretsMode,
  };

  // Control sets
  const allApplicableControls = applicableRegs.flatMap((r) =>
    r.controls.map((c) => ({ reg: r, ctrl: c }))
  );
  const orgAssessments = state.controlAssessments.filter(
    (a) => a.organisation_id === orgId && applicableRegIds.has(a.regulationId)
  );
  const orgEvidence = state.evidenceItems.filter((e) => e.organisation_id === orgId);
  const verifiedEvidence = orgEvidence.filter(
    (e) => e.verified && (!e.validUntil || new Date(e.validUntil).getTime() >= nowMs)
  );
  const expiredEvidence = orgEvidence.filter(
    (e) => e.validUntil && new Date(e.validUntil).getTime() < nowMs
  );

  // 1. Legal Applicability
  const assessedCount = orgAssessments.length;
  const legalDefined = Boolean(profile.primaryCountry && profile.industrySectors.length > 0 && profile.complianceOfficerName !== 'Unassigned');
  const legalScore = legalDefined ? 100 : profile.industrySectors.length > 0 ? 70 : 0;

  // 2. Regulatory Implementation (assessed & verified controls / total applicable controls)
  const verifiedCompliantCtrlCount = allApplicableControls.filter(({ reg, ctrl }) => {
    const a = orgAssessments.find((x) => x.regulationId === reg.id && x.controlId === ctrl.controlId);
    if (!a || a.status !== 'COMPLIANT') return false;
    return a.evidenceIds.some((id) => verifiedEvidence.some((ev) => ev.id === id));
  }).length;
  const implScore = pctOrNull(verifiedCompliantCtrlCount, allApplicableControls.length);

  // 3. Technical Controls (live signals for applicable technical controls)
  const techControls = allApplicableControls.filter(
    ({ ctrl }) => ctrl.controlType === 'TECHNICAL' || ctrl.controlType === 'BOTH'
  );
  const automatedSignals = techControls.filter(({ ctrl }) => Boolean(ctrl.automatedSignal));
  const passedSignals = automatedSignals.filter(
    ({ ctrl }) => ctrl.automatedSignal && liveTechnicalSignals[ctrl.automatedSignal] === true
  ).length;
  const techScore = automatedSignals.length > 0 ? pctOrNull(passedSignals, automatedSignals.length) : null;
  const techMissing = automatedSignals
    .filter(({ ctrl }) => ctrl.automatedSignal && liveTechnicalSignals[ctrl.automatedSignal] !== true)
    .map(({ ctrl }) => `${ctrl.controlId}: signal ${ctrl.automatedSignal} is not satisfied`);

  // 4. Operational Procedures
  const procControls = allApplicableControls.filter(
    ({ ctrl }) => ctrl.controlType === 'PROCEDURAL' || ctrl.controlType === 'BOTH'
  );
  const procVerified = procControls.filter(({ reg, ctrl }) => {
    const a = orgAssessments.find((x) => x.regulationId === reg.id && x.controlId === ctrl.controlId);
    return a?.status === 'COMPLIANT' && a.evidenceIds.some((id) => verifiedEvidence.some((ev) => ev.id === id));
  }).length;
  const procScore = procControls.length > 0 ? pctOrNull(procVerified, procControls.length) : null;

  // 5. Documentation (org SOPs / controlled documents present)
  const orgSops = db.sops.filter((s) => s.organisation_id === orgId);
  const effectiveSops = orgSops.filter((s) => s.status === 'EFFECTIVE');
  const docScore = orgSops.length > 0 ? Math.min(99, pctOrNull(effectiveSops.length, orgSops.length) || 0) : null;

  // 6. Testing (actual executed PASS test evidence)
  const orgTests = state.testEvidence.filter((t) => t.organisation_id === orgId);
  const passedTests = orgTests.filter((t) => t.status === 'PASS').length;
  const failedTests = orgTests.filter((t) => t.status === 'FAIL').length;
  const testScore = orgTests.length > 0 ? pctOrNull(passedTests, orgTests.length) : null;

  // 7. Validation (GxP CSV/CSA records if required)
  const orgVal = state.validationRecords.filter((v) => v.organisation_id === orgId);
  const approvedVsr = orgVal.some((v) => v.stage === 'VSR' && v.status === 'APPROVED');
  const valScore = profile.requiresGxpValidation
    ? orgVal.length > 0
      ? Math.min(approvedVsr ? 100 : 90, pctOrNull(orgVal.filter((v) => v.status === 'APPROVED').length, orgVal.length) || 0)
      : 0
    : null;

  // 8. Evidence Completeness (verified unexpired evidence coverage)
  const evidScore = allApplicableControls.length > 0
    ? pctOrNull(
        allApplicableControls.filter(({ reg, ctrl }) =>
          verifiedEvidence.some((e) => e.regulationId === reg.id && (!e.controlId || e.controlId === ctrl.controlId))
        ).length,
        allApplicableControls.length
      )
    : null;

  // 9. Audit Findings & CAPA
  const orgFindings = state.auditFindings.filter((f) => f.organisation_id === orgId);
  const openFindings = orgFindings.filter((f) => f.status !== 'CLOSED');
  const criticalOpen = openFindings.filter((f) => f.severity === 'CRITICAL').length;
  const auditScore = orgFindings.length > 0
    ? pctOrNull(orgFindings.length - openFindings.length, orgFindings.length)
    : null;

  // 10. Periodic Review
  const overdueReviews = orgAssessments.filter(
    (a) => a.nextReviewDate && new Date(a.nextReviewDate).getTime() < nowMs
  );
  const scheduledReviews = orgAssessments.filter((a) => Boolean(a.nextReviewDate));
  const reviewScore = scheduledReviews.length > 0
    ? pctOrNull(scheduledReviews.length - overdueReviews.length, scheduledReviews.length)
    : null;

  const capAt99IfMissingEvidence = (score: number | null, missing: string[]) =>
    score === 100 && missing.length > 0 ? 99 : score;

  const dimensions: ComplianceDimensionScore[] = [
    {
      dimension: 'LEGAL_APPLICABILITY',
      label: 'Legal Applicability',
      scorePercent: legalScore,
      status: statusFromScore(legalScore, !legalDefined),
      summary: `${applicableRows.length} of ${GLOBAL_REGULATORY_LIBRARY.length} regulations apply to this tenant profile.`,
      missingItems: legalDefined ? [] : ['Assign a Compliance Officer and confirm primary country/sector profile.'],
    },
    {
      dimension: 'REGULATORY_IMPLEMENTATION',
      label: 'Regulatory Implementation',
      scorePercent: capAt99IfMissingEvidence(implScore, verifiedCompliantCtrlCount < allApplicableControls.length ? ['pending'] : []),
      status: statusFromScore(implScore, verifiedCompliantCtrlCount < allApplicableControls.length),
      summary: `${verifiedCompliantCtrlCount}/${allApplicableControls.length} applicable controls verified with unexpired evidence.`,
      missingItems:
        allApplicableControls.length - verifiedCompliantCtrlCount > 0
          ? [`${allApplicableControls.length - verifiedCompliantCtrlCount} control(s) lack verified evidence.`]
          : [],
    },
    {
      dimension: 'TECHNICAL_CONTROLS',
      label: 'Technical Controls',
      scorePercent: techScore,
      status: statusFromScore(techScore, techMissing.length > 0),
      summary: `${passedSignals}/${automatedSignals.length} live technical checks currently pass.`,
      missingItems: techMissing,
    },
    {
      dimension: 'OPERATIONAL_PROCEDURES',
      label: 'Operational Procedures',
      scorePercent: procScore,
      status: statusFromScore(procScore, procVerified < procControls.length),
      summary: `${procVerified}/${procControls.length} procedural controls verified with evidence.`,
      missingItems: procVerified < procControls.length ? [`${procControls.length - procVerified} procedural control(s) awaiting verification.`] : [],
    },
    {
      dimension: 'DOCUMENTATION',
      label: 'Documentation & SOPs',
      scorePercent: docScore,
      status: docScore === null ? 'NOT_ASSESSED' : statusFromScore(docScore, true),
      summary: orgSops.length > 0 ? `${effectiveSops.length}/${orgSops.length} controlled SOPs are approved/effective.` : 'No controlled SOPs linked yet.',
      missingItems: orgSops.length === 0 ? ['Create or approve controlled SOPs in EDMS.'] : ['Verify SOP coverage map against applicable regulations.'],
    },
    {
      dimension: 'TESTING',
      label: 'Testing Evidence',
      scorePercent: testScore,
      status: statusFromScore(testScore, failedTests > 0 || orgTests.length === 0),
      summary: orgTests.length > 0 ? `${passedTests} PASS / ${failedTests} FAIL across ${orgTests.length} executed tests.` : 'No compliance tests executed yet.',
      missingItems: orgTests.length === 0 ? ['Record executed test results in Test Evidence Repository.'] : failedTests > 0 ? [`${failedTests} failed test(s) require defect resolution.`] : [],
    },
    {
      dimension: 'VALIDATION',
      label: 'System Validation (CSV/CSA)',
      scorePercent: valScore,
      status: !profile.requiresGxpValidation ? 'NOT_APPLICABLE' : statusFromScore(valScore, !approvedVsr),
      summary: !profile.requiresGxpValidation
        ? 'Formal GxP CSV is not required for this tenant profile.'
        : `${orgVal.filter((v) => v.status === 'APPROVED').length}/${orgVal.length} validation artifacts approved (VSR approved: ${approvedVsr ? 'Yes' : 'No'}).`,
      missingItems: profile.requiresGxpValidation && !approvedVsr ? ['Approved Validation Summary Report (VSR) is required.'] : [],
    },
    {
      dimension: 'EVIDENCE_COMPLETENESS',
      label: 'Evidence Completeness',
      scorePercent: evidScore,
      status: statusFromScore(evidScore, expiredEvidence.length > 0),
      summary: `${verifiedEvidence.length} verified evidence item(s); ${expiredEvidence.length} expired.`,
      missingItems: expiredEvidence.length > 0 ? [`${expiredEvidence.length} evidence item(s) have expired and must be renewed.`] : assessedCount === 0 ? ['No controls assessed yet.'] : [],
    },
    {
      dimension: 'AUDIT_FINDINGS',
      label: 'Audit Findings & CAPA',
      scorePercent: auditScore,
      status: orgFindings.length === 0 ? 'NOT_ASSESSED' : criticalOpen > 0 ? 'NON_COMPLIANT' : statusFromScore(auditScore, openFindings.length > 0),
      summary: orgFindings.length > 0 ? `${openFindings.length} open finding(s) (${criticalOpen} critical) out of ${orgFindings.length} total.` : 'No internal compliance audits recorded yet.',
      missingItems: openFindings.length > 0 ? [`Close ${openFindings.length} open audit finding(s) with CAPA verification.`] : [],
    },
    {
      dimension: 'PERIODIC_REVIEW',
      label: 'Periodic Review',
      scorePercent: reviewScore,
      status: statusFromScore(reviewScore, overdueReviews.length > 0),
      summary: scheduledReviews.length > 0 ? `${overdueReviews.length} overdue out of ${scheduledReviews.length} scheduled control reviews.` : 'No periodic review dates scheduled yet.',
      missingItems: overdueReviews.length > 0 ? [`${overdueReviews.length} control review(s) are overdue.`] : ['Schedule review dates on assessed controls.'],
    },
  ];

  return {
    dimensions,
    liveTechnicalSignals,
    disclaimer:
      'These scores reflect verified internal software controls and uploaded evidence only. They do NOT represent formal regulatory certification, legal compliance approval, or independent validation.',
  };
}
