import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import type { ErpUser } from '../src/types/erp.ts';
import { GLOBAL_REGULATORY_LIBRARY } from '../src/config/globalRegulatoryLibrary.config.ts';
import { evaluateGlobalStandardsReadiness } from '../src/config/complianceStandards.config.ts';
import {
  buildApplicabilityMatrix,
  computeTenDimensionScores,
  ensureGlobalComplianceState,
  getOrCreateOrgComplianceProfile,
} from './globalComplianceEngine.ts';
import { mountGlobalComplianceRoutes } from './globalComplianceRoutes.ts';
import { getErpStoreSync, initializeErpStore, saveErpStore } from './erpStore.ts';

function makeUser(overrides: Partial<ErpUser> = {}): ErpUser {
  return {
    id: overrides.id || 'USR-GRC-MAKER',
    organisation_id: overrides.organisation_id || 'ORG-GRC-TEST-PHARMA',
    name: overrides.name || 'Meera Maker',
    email: overrides.email || 'meera.maker@grc-test.example.com',
    mobile: '9999999999',
    department: overrides.department || 'Quality Assurance',
    roleTitle: overrides.roleTitle || 'QA Lead',
    roleTemplate: overrides.roleTemplate || 'QA_HEAD',
    status: 'ACTIVE',
    isSuperAdmin: overrides.isSuperAdmin ?? false,
    isSuperDeveloper: false,
    passwordHash: 'test-hash',
    privileges: {},
    createdAt: new Date().toISOString(),
  } as unknown as ErpUser;
}

async function httpJson(
  baseUrl: string,
  method: string,
  path: string,
  user: ErpUser,
  body?: unknown
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-test-user': JSON.stringify({
        id: user.id,
        organisation_id: user.organisation_id,
        name: user.name,
        email: user.email,
        roleTemplate: user.roleTemplate,
        isSuperAdmin: user.isSuperAdmin,
        status: user.status,
      }),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

async function runTests() {
  let passed = 0;
  const check = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed++;
    console.log(`PASS [${passed}]: ${name}`);
  };

  await initializeErpStore();

  const PHARMA_ORG = 'ORG-GRC-TEST-PHARMA';
  const FINTECH_ORG = 'ORG-GRC-TEST-FINTECH';
  const MFG_ORG = 'ORG-GRC-TEST-MFG';

  const makerA = makeUser({ id: 'USR-GRC-MAKER-A', organisation_id: PHARMA_ORG, name: 'Meera Maker' });
  const checkerA = makeUser({ id: 'USR-GRC-CHECKER-A', organisation_id: PHARMA_ORG, name: 'Vikram Checker' });
  const userB = makeUser({ id: 'USR-GRC-USER-B', organisation_id: FINTECH_ORG, name: 'Riya Fintech' });

  const app = express();
  app.use(express.json());
  const router = express.Router();
  mountGlobalComplianceRoutes(router, {
    requireAuth: (req, res, next) => {
      const raw = req.header('x-test-user');
      if (!raw) {
        res.status(401).json({ ok: false, error: 'Unauthorized' });
        return;
      }
      (req as express.Request & { authUser?: ErpUser }).authUser = JSON.parse(raw) as ErpUser;
      next();
    },
    resolveEffectiveOrg: (actor, requestedOrgId) => {
      if (requestedOrgId && requestedOrgId !== actor.organisation_id && !actor.isSuperAdmin) {
        throw Object.assign(new Error('Cross-tenant access denied.'), { statusCode: 403 });
      }
      return requestedOrgId || actor.organisation_id;
    },
  });
  app.use('/api', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Library integrity & non-copyright metadata
    await check('Library contains 3 layers with non-empty official URLs and copyright notes', () => {
      const layers = new Set(GLOBAL_REGULATORY_LIBRARY.map((r) => r.layer));
      assert.equal(layers.has('GLOBAL_CORE'), true);
      assert.equal(layers.has('INDUSTRY'), true);
      assert.equal(layers.has('COUNTRY'), true);
      for (const r of GLOBAL_REGULATORY_LIBRARY) {
        assert.ok(r.officialSourceUrl.startsWith('https://'), `${r.id} missing https officialSourceUrl`);
        assert.ok(r.copyrightNote.length > 5, `${r.id} missing copyrightNote`);
        assert.ok(r.controls.length > 0, `${r.id} missing controls`);
      }
    });

    // 2. Pharma tenant applicability isolation
    await check('Pharma tenant gets Part 11 / Annex 11 / GAMP 5 / Schedule M / ALCOA+ and NOT RBI / PCI / FSSAI / CIBRC', () => {
      const db = getErpStoreSync();
      const profile = getOrCreateOrgComplianceProfile(db, PHARMA_ORG, makerA);
      profile.primaryCountry = 'INDIA';
      profile.operatingJurisdictions = ['INDIA', 'EU', 'USA', 'GLOBAL'];
      profile.industrySectors = ['PHARMA_BIOTECH'];
      profile.dataCategoriesProcessed = ['EMPLOYEE_PII', 'GXP_BATCH_LAB_RECORDS', 'FINANCIAL_STATUTORY'];
      profile.handlesPaymentCardData = false;
      profile.handlesMedicalDevices = false;
      profile.operatesOtScada = false;
      profile.requiresGxpValidation = true;
      profile.complianceOfficerName = 'Meera Maker';

      const matrix = buildApplicabilityMatrix(db, PHARMA_ORG, profile);
      const byId = new Map(matrix.map((m) => [m.regulationId, m]));

      assert.equal(byId.get('FDA_21_CFR_PART_11')?.applicable, true);
      assert.equal(byId.get('EU_GMP_ANNEX_11')?.applicable, true);
      assert.equal(byId.get('GAMP_5')?.applicable, true);
      assert.equal(byId.get('INDIA_SCHEDULE_M_CDSCO')?.applicable, true);
      assert.equal(byId.get('ALCOA_PLUS')?.applicable, true);

      assert.equal(byId.get('RBI_IT_GOVERNANCE')?.applicable, false);
      assert.equal(byId.get('PCI_DSS_4')?.applicable, false);
      assert.equal(byId.get('FSSAI_HACCP_ISO22000')?.applicable, false);
      assert.equal(byId.get('INDIA_CIBRC_INSECTICIDES')?.applicable, false);
      assert.equal(byId.get('ISO_13485_QMSR')?.applicable, false);
      assert.equal(byId.get('IEC_62443')?.applicable, false);

      for (const row of matrix) {
        assert.ok(row.rationale.trim().length > 15, `${row.regulationId} must include plain-language rationale`);
      }
      saveErpStore(db);
    });

    // 3. Fintech tenant isolation + PCI DSS conditional activation
    await check('Fintech tenant gets RBI IT Governance without Pharma GMP; PCI DSS activates only with card data', () => {
      const db = getErpStoreSync();
      const profile = getOrCreateOrgComplianceProfile(db, FINTECH_ORG, userB);
      profile.primaryCountry = 'INDIA';
      profile.operatingJurisdictions = ['INDIA', 'GLOBAL'];
      profile.industrySectors = ['BFSI_FINTECH'];
      profile.dataCategoriesProcessed = ['CUSTOMER_PII', 'FINANCIAL_STATUTORY'];
      profile.handlesPaymentCardData = false;
      profile.requiresGxpValidation = false;

      let matrix = buildApplicabilityMatrix(db, FINTECH_ORG, profile);
      let byId = new Map(matrix.map((m) => [m.regulationId, m]));
      assert.equal(byId.get('RBI_IT_GOVERNANCE')?.applicable, true);
      assert.equal(byId.get('FDA_21_CFR_PART_11')?.applicable, false);
      assert.equal(byId.get('INDIA_SCHEDULE_M_CDSCO')?.applicable, false);
      assert.equal(byId.get('PCI_DSS_4')?.applicable, false);

      profile.handlesPaymentCardData = true;
      matrix = buildApplicabilityMatrix(db, FINTECH_ORG, profile);
      byId = new Map(matrix.map((m) => [m.regulationId, m]));
      assert.equal(byId.get('PCI_DSS_4')?.applicable, true);
      saveErpStore(db);
    });

    // 4. Conditional gates for Medical Devices & OT/SCADA
    await check('ISO 13485 requires medical devices flag; IEC 62443 requires OT/SCADA flag', () => {
      const db = getErpStoreSync();
      const profile = getOrCreateOrgComplianceProfile(db, MFG_ORG, makerA);
      profile.industrySectors = ['MANUFACTURING'];
      profile.handlesMedicalDevices = false;
      profile.operatesOtScada = false;

      let byId = new Map(buildApplicabilityMatrix(db, MFG_ORG, profile).map((m) => [m.regulationId, m]));
      assert.equal(byId.get('ISO_13485_QMSR')?.applicable, false);
      assert.equal(byId.get('IEC_62443')?.applicable, false);

      profile.handlesMedicalDevices = true;
      profile.operatesOtScada = true;
      byId = new Map(buildApplicabilityMatrix(db, MFG_ORG, profile).map((m) => [m.regulationId, m]));
      assert.equal(byId.get('ISO_13485_QMSR')?.applicable, true);
      assert.equal(byId.get('IEC_62443')?.applicable, true);
      saveErpStore(db);
    });

    // 5. Evidence gate blocks COMPLIANT without verified unexpired evidence
    await check('POST /grc/controls/assess blocks COMPLIANT without verified unexpired evidence (HTTP 400)', async () => {
      const blocked = await httpJson(baseUrl, 'POST', '/api/grc/controls/assess', makerA, {
        orgId: PHARMA_ORG,
        regulationId: 'ISO_IEC_27001',
        controlId: 'ISMS-01',
        status: 'COMPLIANT',
        evidenceIds: [],
      });
      assert.equal(blocked.status, 400);
      assert.equal(blocked.data.code, 'EVIDENCE_REQUIRED');
    });

    // 6. Upload + Maker-Checker verify evidence + allow COMPLIANT once verified
    let verifiedEvId = '';
    await check('Evidence verification enforces Maker-Checker and enables COMPLIANT assessment', async () => {
      const upload = await httpJson(baseUrl, 'POST', '/api/grc/evidence', makerA, {
        orgId: PHARMA_ORG,
        regulationId: 'ISO_IEC_27001',
        controlId: 'ISMS-01',
        title: 'Q4 Access Review Report',
        referenceCode: 'EV-AR-2025-Q4',
        evidenceType: 'AUDIT_REPORT',
        validUntil: '2029-12-31',
      });
      assert.equal(upload.status, 201);
      const ev = upload.data.evidence as { id: string; verified: boolean };
      assert.equal(ev.verified, false);
      verifiedEvId = ev.id;

      // Same maker cannot verify own evidence
      const selfVerify = await httpJson(baseUrl, 'POST', `/api/grc/evidence/${ev.id}/verify`, makerA, {
        orgId: PHARMA_ORG,
      });
      assert.equal(selfVerify.status, 403);
      assert.equal(selfVerify.data.code, 'MAKER_CHECKER_VIOLATION');

      // Different checker verifies
      const okVerify = await httpJson(baseUrl, 'POST', `/api/grc/evidence/${ev.id}/verify`, checkerA, {
        orgId: PHARMA_ORG,
      });
      assert.equal(okVerify.status, 200);
      assert.equal((okVerify.data.evidence as { verified: boolean }).verified, true);

      // Now COMPLIANT is allowed
      const assess = await httpJson(baseUrl, 'POST', '/api/grc/controls/assess', checkerA, {
        orgId: PHARMA_ORG,
        regulationId: 'ISO_IEC_27001',
        controlId: 'ISMS-01',
        status: 'COMPLIANT',
        evidenceIds: [verifiedEvId],
      });
      assert.equal(assess.status, 200);
      assert.equal((assess.data.assessment as { status: string }).status, 'COMPLIANT');
    });

    // 7. Validation Maker-Checker + e-signature proof
    await check('CSV validation artifact requires independent approver and produces e-signature proof', async () => {
      const create = await httpJson(baseUrl, 'POST', '/api/grc/validation', makerA, {
        orgId: PHARMA_ORG,
        artifactRef: 'VSR-TEST-001',
        title: 'Validation Summary Report',
        stage: 'VSR',
        gampCategory: 'CAT_4',
      });
      assert.equal(create.status, 201);
      const recId = (create.data.record as { id: string }).id;

      const selfApprove = await httpJson(baseUrl, 'POST', `/api/grc/validation/${recId}/approve`, makerA, {
        orgId: PHARMA_ORG,
      });
      assert.equal(selfApprove.status, 403);
      assert.equal(selfApprove.data.code, 'MAKER_CHECKER_VIOLATION');

      const approve = await httpJson(baseUrl, 'POST', `/api/grc/validation/${recId}/approve`, checkerA, {
        orgId: PHARMA_ORG,
      });
      assert.equal(approve.status, 200);
      const rec = approve.data.record as { status: string; signatureId?: string };
      assert.equal(rec.status, 'APPROVED');
      assert.ok(rec.signatureId, 'Expected signatureId from createFormalSignatureProof');
    });

    // 8. Audit finding closure enforces Maker-Checker + effectiveness check + e-signature
    await check('Audit finding closure enforces Maker-Checker and effectiveness verification', async () => {
      const create = await httpJson(baseUrl, 'POST', '/api/grc/audits/findings', makerA, {
        orgId: PHARMA_ORG,
        title: 'Missing quarterly access sign-off',
        regulationId: 'ISO_IEC_27001',
        severity: 'MAJOR',
      });
      assert.equal(create.status, 201);
      const findingId = (create.data.finding as { id: string }).id;

      const noEff = await httpJson(baseUrl, 'POST', `/api/grc/audits/findings/${findingId}/close`, checkerA, {
        orgId: PHARMA_ORG,
        effectivenessCheck: '',
      });
      assert.equal(noEff.status, 400);
      assert.equal(noEff.data.code, 'EFFECTIVENESS_REQUIRED');

      const selfClose = await httpJson(baseUrl, 'POST', `/api/grc/audits/findings/${findingId}/close`, makerA, {
        orgId: PHARMA_ORG,
        effectivenessCheck: 'Reviewed and signed.',
      });
      assert.equal(selfClose.status, 403);

      const close = await httpJson(baseUrl, 'POST', `/api/grc/audits/findings/${findingId}/close`, checkerA, {
        orgId: PHARMA_ORG,
        effectivenessCheck: 'Verified signed Q4 review in evidence vault.',
      });
      assert.equal(close.status, 200);
      assert.equal((close.data.finding as { status: string }).status, 'CLOSED');
      assert.ok((close.data.finding as { signatureId?: string }).signatureId);
    });

    // 9. Regulatory change requires human review
    await check('Regulatory change logs with humanReviewRequired=true and requires authorised approval', async () => {
      const create = await httpJson(baseUrl, 'POST', '/api/grc/changes', makerA, {
        orgId: PHARMA_ORG,
        title: 'Schedule M Amendment Update',
        regulationId: 'INDIA_SCHEDULE_M_CDSCO',
        authority: 'CDSCO',
        sourceUrl: 'https://cdsco.gov.in/',
      });
      assert.equal(create.status, 201);
      const chg = create.data.change as { id: string; humanReviewRequired: boolean; status: string };
      assert.equal(chg.humanReviewRequired, true);
      assert.equal(chg.status, 'DETECTED');

      const approve = await httpJson(baseUrl, 'POST', `/api/grc/changes/${chg.id}/approve`, checkerA, {
        orgId: PHARMA_ORG,
      });
      assert.equal(approve.status, 200);
      assert.equal((approve.data.change as { status: string }).status, 'APPROVED_CLOSED');
    });

    // 10. Third-party defaults to PENDING_VERIFICATION & OT internet exposure flags CRITICAL_EXPOSURE
    await check('Third-party defaults to PENDING_VERIFICATION; internet-exposed OT asset flags CRITICAL_EXPOSURE', async () => {
      const tp = await httpJson(baseUrl, 'POST', '/api/grc/third-party', makerA, {
        orgId: PHARMA_ORG,
        vendorName: 'Example Cloud Relay',
        serviceCategory: 'EMAIL',
        dpaSigned: true,
      });
      assert.equal(tp.status, 201);
      assert.equal((tp.data.thirdParty as { independentVerificationStatus: string }).independentVerificationStatus, 'PENDING_VERIFICATION');

      const ot = await httpJson(baseUrl, 'POST', '/api/grc/ot-assets', makerA, {
        orgId: PHARMA_ORG,
        assetName: 'Plant A Cooling PLC',
        assetType: 'PLC',
        publicInternetExposed: true,
        isolatedFromCorporateErp: false,
      });
      assert.equal(ot.status, 201);
      assert.equal((ot.data.asset as { riskStatus: string }).riskStatus, 'CRITICAL_EXPOSURE');
    });

    // 11. Test evidence requires actualResult before PASS
    await check('POST /grc/tests rejects PASS without actual observed result', async () => {
      const bad = await httpJson(baseUrl, 'POST', '/api/grc/tests', makerA, {
        orgId: PHARMA_ORG,
        requirementId: 'ISMS-02',
        description: 'Verify audit chain detects tamper',
        status: 'PASS',
        actualResult: '',
      });
      assert.equal(bad.status, 400);
      assert.equal(bad.data.code, 'ACTUAL_RESULT_REQUIRED');

      const ok = await httpJson(baseUrl, 'POST', '/api/grc/tests', makerA, {
        orgId: PHARMA_ORG,
        requirementId: 'ISMS-02',
        description: 'Verify audit chain detects tamper',
        status: 'PASS',
        actualResult: 'Tampered entry flagged at expected index',
      });
      assert.equal(ok.status, 201);
    });

    // 12. 10-Dimension scoring refuses false 100% implementation when controls remain unverified
    await check('10D scoring refuses 100% implementation when mandatory controls remain unverified', () => {
      const db = getErpStoreSync();
      const profile = getOrCreateOrgComplianceProfile(db, PHARMA_ORG, makerA);
      const matrix = buildApplicabilityMatrix(db, PHARMA_ORG, profile);
      const scoring = computeTenDimensionScores(
        db,
        PHARMA_ORG,
        profile,
        matrix,
        { ok: true, totalEntries: 5, chainedEntries: 5, tamperedIds: [], brokenLinkIds: [] },
        { primaryExists: true, backupExists: true }
      );
      assert.equal(scoring.dimensions.length, 10);
      const impl = scoring.dimensions.find((d) => d.dimension === 'REGULATORY_IMPLEMENTATION');
      assert.ok(impl && impl.scorePercent !== null && impl.scorePercent < 100, 'Implementation must not report 100%');
      assert.ok(scoring.disclaimer.toLowerCase().includes('not represent formal regulatory certification'));
    });

    // 13. Cross-tenant isolation blocks ORG-B from reading ORG-A records
    await check('Cross-tenant isolation blocks Fintech user from reading Pharma GRC overview', async () => {
      const denied = await httpJson(baseUrl, 'GET', `/api/grc/overview?orgId=${PHARMA_ORG}`, userB);
      assert.ok(denied.status === 403 || denied.status === 500);
      assert.equal(denied.data.ok, false);
    });

    // 14. Backward compatibility with existing evaluateGlobalStandardsReadiness
    await check('Existing evaluateGlobalStandardsReadiness remains backward compatible', () => {
      const db = getErpStoreSync();
      const res = evaluateGlobalStandardsReadiness(
        db,
        PHARMA_ORG,
        { ok: true, chainedEntries: 1, tamperedIds: [], brokenLinkIds: [] },
        { primaryExists: true, backupExists: true }
      );
      assert.ok(res.standardsCount > 0);
    });

    console.log(`\nALL ${passed} GLOBAL REGULATORY COMPLIANCE TESTS PASSED`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    // Clean up test org fixtures cleanly
    const db = getErpStoreSync();
    const state = ensureGlobalComplianceState(db);
    const testOrgs = new Set([PHARMA_ORG, FINTECH_ORG, MFG_ORG]);
    state.orgProfiles = state.orgProfiles.filter((x) => !testOrgs.has(x.organisation_id));
    state.controlAssessments = state.controlAssessments.filter((x) => !testOrgs.has(x.organisation_id));
    state.evidenceItems = state.evidenceItems.filter((x) => !testOrgs.has(x.organisation_id));
    state.validationRecords = state.validationRecords.filter((x) => !testOrgs.has(x.organisation_id));
    state.privacyAssets = state.privacyAssets.filter((x) => !testOrgs.has(x.organisation_id));
    state.privacyRequests = state.privacyRequests.filter((x) => !testOrgs.has(x.organisation_id));
    state.privacyBreaches = state.privacyBreaches.filter((x) => !testOrgs.has(x.organisation_id));
    state.auditPlans = state.auditPlans.filter((x) => !testOrgs.has(x.organisation_id));
    state.auditFindings = state.auditFindings.filter((x) => !testOrgs.has(x.organisation_id));
    state.regulatoryChanges = state.regulatoryChanges.filter((x) => !testOrgs.has(x.organisation_id));
    state.thirdPartyAssessments = state.thirdPartyAssessments.filter((x) => !testOrgs.has(x.organisation_id));
    state.otAssets = state.otAssets.filter((x) => !testOrgs.has(x.organisation_id));
    state.testEvidence = state.testEvidence.filter((x) => !testOrgs.has(x.organisation_id));
    db.auditLogs = db.auditLogs.filter((l) => !testOrgs.has(l.organisation_id));
    saveErpStore(db);
  }
}

runTests().catch((err) => {
  console.error('GLOBAL COMPLIANCE TEST FAILED:', err);
  process.exit(1);
});
