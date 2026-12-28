import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createExpressApp, ensureAppReady } from './app.ts';
import { clearEnvCache } from './envConfig.ts';
import { initializeErpStore, resetStoreCacheForTests } from './erpStore.ts';
import {
  evaluateWestgardRules,
  parseAndValidateInstrumentMessage,
  verifyVivaAuditIntegrity,
} from './vivaProeEngine.ts';
import type { VivaAuditEvent } from '../src/types/vivaProe.ts';

function readHash(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function main() {
  const liveStorePath = path.resolve(process.cwd(), 'server', 'data', 'erp-store.json');
  const hashBefore = readHash(liveStorePath);

  // Unit tests: Westgard multirules & zero-invented-limits behavior
  const noCfg = evaluateWestgardRules({ measuredValue: 500, configuredMean: null, configuredSd: null, enabledRules: ['1_3s'], recentZScores: [] });
  assert.equal(noCfg.status, 'PENDING_CONFIG');
  assert.equal(noCfg.zScore, null);

  const w13s = evaluateWestgardRules({ measuredValue: 135, configuredMean: 100, configuredSd: 10, enabledRules: ['1_2s', '1_3s'], recentZScores: [] });
  assert.equal(w13s.status, 'OUT_OF_CONTROL');
  assert.ok(w13s.flags.includes('1_3s'));

  const w12s = evaluateWestgardRules({ measuredValue: 125, configuredMean: 100, configuredSd: 10, enabledRules: ['1_2s', '1_3s'], recentZScores: [] });
  assert.equal(w12s.status, 'WARNING');
  assert.ok(w12s.flags.includes('1_2s'));

  const w22s = evaluateWestgardRules({ measuredValue: 122, configuredMean: 100, configuredSd: 10, enabledRules: ['2_2s'], recentZScores: [2.4] });
  assert.equal(w22s.status, 'OUT_OF_CONTROL');
  assert.ok(w22s.flags.includes('2_2s'));

  const wr4s = evaluateWestgardRules({ measuredValue: 122, configuredMean: 100, configuredSd: 10, enabledRules: ['R_4s'], recentZScores: [-2.1] });
  assert.equal(wr4s.status, 'OUT_OF_CONTROL');
  assert.ok(wr4s.flags.includes('R_4s'));

  // Unit tests: HL7 v2 & ASTM parsing & malformed rejection
  const hl7Ok = parseAndValidateInstrumentMessage({
    protocol: 'HL7_V2',
    sourceInstrumentId: 'VIVA-TEST',
    assayMappings: [],
    rawPayload: 'MSH|^~\\&|VIVA|LAB|ERP|LAB|20261228||ORU^R01|MSG001|P|2.5\nOBR|1|SMP-1001||TOX\nOBX|1|NM|DOA-THC^Cannabinoids||45|ng/mL|||H|||F',
  });
  assert.equal(hl7Ok.validationErrors.length, 0);
  assert.equal(hl7Ok.ackCode, 'AA');
  assert.equal(hl7Ok.parsedRecords[0].assayCode, 'DOA-THC');
  assert.equal(hl7Ok.parsedRecords[0].resultValue, '45');

  const astmOk = parseAndValidateInstrumentMessage({
    protocol: 'ASTM_E1394',
    sourceInstrumentId: 'VIVA-TEST',
    assayMappings: [],
    rawPayload: 'H|\\^&|||VIVA|||||||P|1\nO|1|SMP-1002\nR|1|^^^TDM-VAN|18.5|ug/mL||N||F',
  });
  assert.equal(astmOk.validationErrors.length, 0);
  assert.equal(astmOk.parsedRecords[0].assayCode, 'TDM-VAN');

  const badHl7 = parseAndValidateInstrumentMessage({
    protocol: 'HL7_V2',
    sourceInstrumentId: 'VIVA-TEST',
    assayMappings: [],
    rawPayload: 'CORRUPT_PAYLOAD',
  });
  assert.ok(badHl7.validationErrors.length > 0);
  assert.equal(badHl7.ackCode, 'AE');

  // Full end-to-end API tests in isolated temp directory
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-viva-test-'));
  const origEnv = { ...process.env };
  process.env.ERP_DATA_DIR = tmpDir;
  process.env.NODE_ENV = 'test';
  process.env.APP_ENV = 'test';
  process.env.VERCEL = '0';
  process.env.DATABASE_URL = '';
  process.env.STRICT_PRODUCTION_SECRETS = 'false';
  process.env.SESSION_SECRET = 'viva-test-session-secret-0123456789abcdef';
  process.env.BACKUP_ENCRYPTION_KEY = 'viva-test-backup-secret-0123456789abcdef';
  clearEnvCache();
  resetStoreCacheForTests();
  await initializeErpStore();
  await ensureAppReady();

  const app = createExpressApp();
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  try {
    const api = async (method: string, url: string, token?: string, body?: unknown) => {
      const res = await fetch(`${baseUrl}${url}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, json: (await res.json()) as Record<string, unknown> };
    };

    // 1. Unauthenticated access rejected
    const unauth = await api('GET', '/api/viva/bootstrap');
    assert.equal(unauth.status, 401);

    // Bootstrap root + login
    const rootPwd = 'StrongRoot!2026#Viva';
    assert.equal((await api('POST', '/api/root-auth/bootstrap-claim', undefined, { name: 'Root Lab', email: 'root@viva.test', password: rootPwd })).status, 201);
    const rootLogin = await api('POST', '/api/root-auth/login', undefined, { identifier: 'root@viva.test', password: rootPwd });
    assert.equal(rootLogin.status, 200);
    const rootToken = rootLogin.json.token as string;

    // Create Org A and Org B
    assert.equal((await api('POST', '/api/erp/organisations', rootToken, {
      organisation_id: 'ORG-VIVA-A', name: 'Viva Lab A', industry: 'Pharmaceuticals & Healthcare', city: 'Pune',
      enabledModules: ['dashboard', 'qm', 'viva_proe', 'mm', 'pm', 'admin'],
      adminName: 'Sup Lab A', adminEmail: 'supa@viva.test', adminPassword: 'SupA@26!',
    })).status, 200);

    assert.equal((await api('POST', '/api/erp/organisations', rootToken, {
      organisation_id: 'ORG-VIVA-B', name: 'Viva Lab B', industry: 'Pharmaceuticals & Healthcare', city: 'Mumbai',
      enabledModules: ['dashboard', 'qm', 'viva_proe', 'admin'],
      adminName: 'Sup Lab B', adminEmail: 'supb@viva.test', adminPassword: 'SupB@26!',
    })).status, 200);

    // Create Operator in Org A
    assert.equal((await api('POST', '/api/erp/users/direct-create', rootToken, {
      orgId: 'ORG-VIVA-A', name: 'Analyst One', email: 'analyst@viva.test',
      department: 'Quality Control & QA', roleTemplate: 'QA_QC_LEAD', password: 'An12@34!',
    })).status, 200);

    const supALogin = await api('POST', '/api/auth/login-password', undefined, { organisationId: 'ORG-VIVA-A', identifier: 'supa@viva.test', password: 'SupA@26!' });
    const supBLogin = await api('POST', '/api/auth/login-password', undefined, { organisationId: 'ORG-VIVA-B', identifier: 'supb@viva.test', password: 'SupB@26!' });
    const analystLogin = await api('POST', '/api/auth/login-password', undefined, { organisationId: 'ORG-VIVA-A', identifier: 'analyst@viva.test', password: 'An12@34!' });
    assert.equal(supALogin.status, 200);
    assert.equal(supBLogin.status, 200);
    assert.equal(analystLogin.status, 200);
    const supAToken = supALogin.json.token as string;
    const supBToken = supBLogin.json.token as string;
    const analystToken = analystLogin.json.token as string;

    // 2. Load reference templates (must stay DRAFT & NOT_VALIDATED with null cutoff!)
    const seedRes = await api('POST', '/api/viva/assays/seed-reference-templates', supAToken, { orgId: 'ORG-VIVA-A' });
    assert.equal(seedRes.status, 201);
    const assays = seedRes.json.assays as Array<{ id: string; assayCode: string; cutoffValue: number | null; validationStatus: string; availabilityStatus: string }>;
    assert.ok(assays.length >= 30);
    assert.ok(assays.every((a) => a.cutoffValue === null && a.validationStatus === 'NOT_VALIDATED' && a.availabilityStatus === 'DRAFT'));

    // Activate assay without validating -> blocked
    const thc = assays.find((a) => a.assayCode === 'DOA-THC')!;
    const badActivate = await api('PATCH', `/api/viva/assays/${thc.id}`, supAToken, { availabilityStatus: 'ACTIVE' });
    assert.equal(badActivate.status, 400);

    // Validate & configure assay explicitly
    const valAssay = await api('PATCH', `/api/viva/assays/${thc.id}`, supAToken, {
      validationStatus: 'VALIDATED', availabilityStatus: 'ACTIVE', units: 'ng/mL',
      cutoffValue: 50, cutoffOperator: '>=', qcMean: 50, qcSd: 5, reason: 'Method validated.',
    });
    assert.equal(valAssay.status, 200);

    // 3. Sample registration + duplicate prevention + accessioning + aliquot
    const smpRes = await api('POST', '/api/viva/samples', analystToken, {
      sampleId: 'VSMP-A-001', barcode: 'BC-A-001', subjectId: 'SUBJ-01', subjectName: 'Pseudonym-01', isPseudonymous: true, specimenType: 'Urine', priority: 'STAT',
    });
    assert.equal(smpRes.status, 201);
    const samplePk = (smpRes.json.sample as { id: string }).id;

    const dupSmp = await api('POST', '/api/viva/samples', analystToken, {
      sampleId: 'VSMP-A-002', barcode: 'BC-A-001', subjectId: 'SUBJ-02', subjectName: 'Pseudonym-02', specimenType: 'Urine',
    });
    assert.equal(dupSmp.status, 409);

    assert.equal((await api('POST', `/api/viva/samples/${samplePk}/accession`, analystToken, { action: 'ACCEPT' })).status, 200);
    assert.equal((await api('POST', `/api/viva/samples/${samplePk}/accession`, analystToken, { action: 'ALIQUOT', aliquotCode: 'VSMP-A-001-A1' })).status, 200);

    // 4. Tenant Isolation: Org B must NOT see Org A samples
    const orgBBoot = await api('GET', '/api/viva/bootstrap', supBToken);
    assert.equal(orgBBoot.status, 200);
    assert.equal((orgBBoot.json.samples as unknown[]).length, 0);

    // 5. Analyzer + Expired reagent block + Valid reagent QA release
    const anzRes = await api('POST', '/api/viva/analyzers', supAToken, {
      equipmentId: 'VIVA-A1', equipmentName: 'Toxicology Analyzer', manufacturer: 'Siemens Healthineers', model: 'Viva-ProE',
    });
    assert.equal(anzRes.status, 201);
    const analyzerPk = (anzRes.json.analyzer as { id: string }).id;

    const expLotRes = await api('POST', '/api/viva/reagents', supAToken, {
      reagentCode: 'RGT-THC', manufacturer: 'Vendor', productName: 'THC Reagent', lotNumber: 'EXP-1', expiryDate: '2020-01-01', receivedQty: 100,
    });
    const expLotPk = (expLotRes.json.reagentLot as { id: string }).id;
    assert.equal((await api('POST', `/api/viva/reagents/${expLotPk}/status`, supAToken, { action: 'RELEASE' })).status, 400);

    const goodLotRes = await api('POST', '/api/viva/reagents', supAToken, {
      reagentCode: 'RGT-THC', manufacturer: 'Vendor', productName: 'THC Reagent', lotNumber: 'GOOD-1', expiryDate: '2030-12-31', receivedQty: 100,
    });
    const goodLotPk = (goodLotRes.json.reagentLot as { id: string }).id;
    assert.equal((await api('POST', `/api/viva/reagents/${goodLotPk}/status`, supAToken, { action: 'RELEASE' })).status, 200);

    // 6. Calibration + Approval (with reauth password)
    const calRes = await api('POST', '/api/viva/calibrations', analystToken, {
      assayPk: thc.id, analyzerPk, calibratorLot: 'CAL-LOT-1', resultSummary: 'Cal curve slope verified',
    });
    const calPk = (calRes.json.calibration as { id: string }).id;
    // Wrong password blocked
    assert.equal((await api('POST', `/api/viva/calibrations/${calPk}/approve`, supAToken, { decision: 'APPROVE', reauthPassword: 'Wrong!' })).status, 401);
    assert.equal((await api('POST', `/api/viva/calibrations/${calPk}/approve`, supAToken, {
      decision: 'APPROVE', reauthPassword: 'SupA@26!', validUntil: '2030-01-01T00:00:00.000Z',
    })).status, 200);

    // 7. QC In-control passes & approves; Out-of-control triggers 1_3s + R_4s, opens deviation & blocks approval
    const goodQc = await api('POST', '/api/viva/qc-runs', analystToken, {
      assayPk: thc.id, analyzerPk, qcMaterialName: 'Tox Ctrl', qcLotNumber: 'QCL-1', qcLevel: 'Level 1', measuredValue: 51,
    });
    assert.equal((goodQc.json.qcRun as { evaluationStatus: string }).evaluationStatus, 'IN_CONTROL');
    const goodQcPk = (goodQc.json.qcRun as { id: string }).id;
    assert.equal((await api('POST', `/api/viva/qc-runs/${goodQcPk}/approve`, supAToken, { decision: 'APPROVE', reauthPassword: 'SupA@26!' })).status, 200);

    const badQc = await api('POST', '/api/viva/qc-runs', analystToken, {
      assayPk: thc.id, analyzerPk, qcMaterialName: 'Tox Ctrl', qcLotNumber: 'QCL-2', qcLevel: 'Level 1', measuredValue: 90,
    });
    assert.equal((badQc.json.qcRun as { evaluationStatus: string }).evaluationStatus, 'OUT_OF_CONTROL');
    assert.ok((badQc.json.qcRun as { linkedDeviationRef: string }).linkedDeviationRef);
    const badQcFlags = (badQc.json.qcRun as { westgardFlags: string[] }).westgardFlags;
    assert.ok(badQcFlags.includes('1_3s'));
    assert.ok(badQcFlags.includes('R_4s'));
    const badQcPk = (badQc.json.qcRun as { id: string }).id;
    assert.equal((await api('POST', `/api/viva/qc-runs/${badQcPk}/approve`, supAToken, { decision: 'APPROVE', reauthPassword: 'SupA@26!' })).status, 400);

    // 8. Result entry, correction preserving original, SoD block, release gate block, & final approval
    const resEntry = await api('POST', '/api/viva/results', analystToken, {
      samplePk, assayPk: thc.id, resultValue: '62', analyzerPk, reagentLotPk: goodLotPk, calibrationPk: calPk, qcRunPk: badQcPk,
    });
    assert.equal(resEntry.status, 201);
    const resultPk = (resEntry.json.result as { id: string }).id;
    assert.equal((resEntry.json.result as { interpretation: string }).interpretation, 'PRESUMPTIVE_POSITIVE_SCREENING_ONLY');

    // Release blocked due to failed QC
    assert.equal((await api('POST', `/api/viva/results/${resultPk}/approve`, supAToken, { decision: 'RELEASED', reauthPassword: 'SupA@26!' })).status, 400);

    // SoD: analyst cannot approve their own result
    assert.equal((await api('POST', `/api/viva/results/${resultPk}/approve`, analystToken, { decision: 'RELEASED', reauthPassword: 'An12@34!' })).status, 403);

    // Result correction preserves original v1
    const corr = await api('POST', `/api/viva/results/${resultPk}/correct`, analystToken, { resultValue: '60', reason: 'Confirmed re-read' });
    assert.equal(corr.status, 200);
    assert.equal((corr.json.result as { revision: number }).revision, 2);
    assert.equal((corr.json.result as { previousVersions: Array<{ resultValue: string }> }).previousVersions[0].resultValue, '62');

    // Fresh result linked to good QC succeeds approval & report generation
    const okResult = await api('POST', '/api/viva/results', analystToken, {
      samplePk, assayPk: thc.id, resultValue: '60', analyzerPk, reagentLotPk: goodLotPk, calibrationPk: calPk, qcRunPk: goodQcPk,
    });
    const okResultPk = (okResult.json.result as { id: string }).id;
    assert.equal((await api('POST', `/api/viva/results/${okResultPk}/approve`, supAToken, { decision: 'RELEASED', reauthPassword: 'SupA@26!' })).status, 200);

    const rpt = await api('POST', '/api/viva/reports', supAToken, { samplePk });
    assert.equal(rpt.status, 201);
    assert.equal((rpt.json.report as { containsScreening: boolean }).containsScreening, true);
    assert.ok((rpt.json.report as { verificationHash: string }).verificationHash);

    // 9. Instrument message ingest: valid, duplicate (409), invalid (422)
    const msgPayload = 'sample_id,assay_code,result_value,units,flags\nVSMP-A-001,DOA-THC,60,ng/mL,';
    assert.equal((await api('POST', '/api/viva/messages/ingest', analystToken, { protocol: 'CSV_IMPORT', sourceInstrumentId: 'VIVA-A1', rawPayload: msgPayload })).status, 201);
    assert.equal((await api('POST', '/api/viva/messages/ingest', analystToken, { protocol: 'CSV_IMPORT', sourceInstrumentId: 'VIVA-A1', rawPayload: msgPayload })).status, 409);
    assert.equal((await api('POST', '/api/viva/messages/ingest', analystToken, { protocol: 'CSV_IMPORT', sourceInstrumentId: 'VIVA-A1', rawPayload: 'bad' })).status, 422);

    // 10. Audit chain integrity verified & detects tampering
    const auditRes = await api('GET', '/api/viva/audit-events', supAToken);
    assert.equal((auditRes.json.integrity as { valid: boolean }).valid, true);
    const eventsChron = [...(auditRes.json.events as VivaAuditEvent[])].reverse();
    eventsChron[0] = { ...eventsChron[0], action: 'TAMPERED' };
    assert.equal(verifyVivaAuditIntegrity(eventsChron).valid, false);

    console.log('PASS: All VIVA-ProE unit, security, workflow, SoD, Westgard, HL7/ASTM, and audit-chain tests passed.');
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    Object.keys(process.env).forEach((k) => {
      if (!(k in origEnv)) delete process.env[k];
    });
    Object.assign(process.env, origEnv);
    clearEnvCache();
    resetStoreCacheForTests();
  }

  assert.equal(readHash(liveStorePath), hashBefore, 'Live server/data/erp-store.json must remain untouched');
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
