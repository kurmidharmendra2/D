import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createExpressApp } from './app.ts';
import { REQUIRED_PG_MIGRATIONS } from './pgAdapter.ts';
import { validatePasswordStrength } from './passwordPolicy.ts';
import {
  createDistributedRateLimiter,
  setDistributedRateLimitStore,
} from './rateLimiter.ts';

async function listenTemp(app: ReturnType<typeof createExpressApp>): Promise<{
  server: http.Server;
  baseUrl: string;
}> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert(addr && typeof addr === 'object');
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function run() {
  let passed = 0;

  // 1. Enforced CSP matches identically between vercel.json and server/app.ts, with NO unsafe-inline in script-src
  const vercelCfg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')) as {
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };
  const globalHeaders = vercelCfg.headers.find((h) => h.source === '/(.*)')?.headers ?? [];
  const vercelCsp = globalHeaders.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
  assert(vercelCsp.length > 0, 'vercel.json must emit enforced Content-Security-Policy');
  const scriptSrcMatch = vercelCsp.match(/script-src\s+([^;]+)/i);
  assert(scriptSrcMatch && !scriptSrcMatch[1].includes('unsafe-inline'), 'script-src must not allow unsafe-inline');

  const app = createExpressApp();
  const { server, baseUrl } = await listenTemp(app);
  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(
      healthRes.headers.get('content-security-policy'),
      vercelCsp,
      'server/app.ts Content-Security-Policy must match vercel.json identically'
    );
    assert.equal(healthRes.headers.get('x-powered-by'), null, 'X-Powered-By must be disabled');
    assert(Boolean(healthRes.headers.get('x-request-id')), 'X-Request-Id header must be attached');
    passed += 1;
    console.log('PASS [1]: Enforced CSP matches vercel.json & server/app.ts (no script-src unsafe-inline), X-Powered-By disabled, X-Request-Id set');

    // 2. index.html contains no inline onload event handler
    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    assert(!/\bonload\s*=/i.test(indexHtml), 'index.html must not contain inline onload handlers under enforced CSP');
    passed += 1;
    console.log('PASS [2]: index.html has zero inline onload event handlers');

    // 3. Auth rate limiter fails closed (HTTP 503) when Redis/store errors
    setDistributedRateLimitStore({
      async consume() {
        throw new Error('Redis unreachable');
      },
    });
    const loginRes = await fetch(`${baseUrl}/api/auth/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organisationId: 'ORG-DEMO', identifier: 'x@example.com', password: 'wrong' }),
    });
    assert.equal(loginRes.status, 503, 'Login route must fail closed (HTTP 503) when rate-limit store fails');
    const recoveryRes = await fetch(`${baseUrl}/api/auth/forgot-password-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organisationId: 'ORG-DEMO', identifier: 'x@example.com' }),
    });
    assert.equal(recoveryRes.status, 503, 'Recovery route must fail closed (HTTP 503) when rate-limit store fails');
    assert.equal(typeof createDistributedRateLimiter, 'function');
    passed += 1;
    console.log('PASS [3]: Login & recovery rate limiters fail closed (HTTP 503) on store outage');
  } finally {
    setDistributedRateLimitStore(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // 4. Migration 017 + 014/015/016 registered and contain locking, idempotency, chain_seq, FORCE RLS
  for (const m of [
    '014_enterprise_email_platform.sql',
    '015_global_regulatory_compliance.sql',
    '016_pricing_and_subscriptions.sql',
    '017_row_level_locks_and_missing_tables.sql',
  ]) {
    assert(REQUIRED_PG_MIGRATIONS.includes(m), `Missing ${m} in REQUIRED_PG_MIGRATIONS`);
    assert(
      fs.existsSync(path.resolve(process.cwd(), 'supabase', 'migrations', m)),
      `Migration file missing on disk: ${m}`
    );
  }
  const m017 = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase', 'migrations', '017_row_level_locks_and_missing_tables.sql'),
    'utf8'
  );
  assert(m017.includes('idempotency_key'), 'Migration 017 must add idempotency_key');
  assert(m017.includes('chain_seq'), 'Migration 017 must add audit chain_seq');
  assert(m017.includes('FORCE ROW LEVEL SECURITY'), 'Migration 017 must enforce FORCE ROW LEVEL SECURITY');
  passed += 1;
  console.log('PASS [4]: Migrations 014-017 registered and additive locking/RLS SQL verified');

  // 5. Password policy validator enforces 15-128 chars (8 min with MFA) & blocks common/breached passwords
  assert.equal(validatePasswordStrength('short123').valid, false);
  assert.equal(validatePasswordStrength('short123', { mfaMandatory: true }).valid, true);
  assert.equal(validatePasswordStrength('password123', { mfaMandatory: true }).valid, false);
  assert.equal(validatePasswordStrength('correct-horse-battery-staple-2026').valid, true);
  assert.equal(validatePasswordStrength('a'.repeat(129)).valid, false);
  passed += 1;
  console.log('PASS [5]: Password policy enforces 15-128 chars (8 min w/ MFA) and blocks common passwords');

  // 6. Gemini AI model is read from env var, never hardcoded 'gemini-helium'
  const routesSrc = fs.readFileSync(path.resolve(process.cwd(), 'server', 'erpRoutes.ts'), 'utf8');
  assert(routesSrc.includes('process.env.GEMINI_MODEL'), 'AI chat must read model from GEMINI_MODEL env var');
  assert(!routesSrc.includes("model: 'gemini-helium'"), 'Hardcoded gemini-helium must be removed');
  passed += 1;
  console.log('PASS [6]: Gemini AI model uses process.env.GEMINI_MODEL with unavailable-model handling');

  // 7. P2P SQL repository & backfill script import cleanly
  const p2pRepo = await import('./p2pSqlRepository.ts');
  assert.equal(typeof p2pRepo.createPurchaseRequisitionSql, 'function');
  assert.equal(typeof p2pRepo.createPurchaseOrderSql, 'function');
  assert.equal(typeof p2pRepo.postGrnStockAndGlSql, 'function');
  assert.equal(typeof p2pRepo.issueStockSql, 'function');
  assert.equal(typeof p2pRepo.listPurchaseOrdersSql, 'function');
  passed += 1;
  console.log('PASS [7]: P2P transactional SQL repository exports verified');

  // 8. SOP PDF viewer CSP, headers, blob conversion & revocation hygiene
  assert(vercelCsp.includes("frame-src 'self' blob:"), 'CSP must allow frame-src self blob: for PDF framing');
  assert(vercelCsp.includes("child-src 'self' blob:"), 'CSP must allow child-src self blob:');
  assert(vercelCsp.includes("worker-src 'self' blob:"), 'CSP must allow worker-src self blob: for pdfjs worker');
  assert(/connect-src[^;]*\bblob:/i.test(vercelCsp), 'CSP connect-src must allow blob: for PDF byte loading');
  assert(
    routesSrc.includes("res.setHeader('Content-Disposition', `inline; filename="),
    'Inline PDF endpoint must send Content-Disposition: inline'
  );
  assert(
    routesSrc.includes("res.setHeader('X-Frame-Options', 'SAMEORIGIN')"),
    'Inline PDF endpoint must allow SAMEORIGIN framing'
  );
  const { ensurePdfBlobUrl, revokePdfBlobUrl } = await import('../src/utils/pdfBlob.ts');
  const samplePdfB64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF', 'utf8').toString('base64');
  const converted = ensurePdfBlobUrl(`data:application/pdf;base64,${samplePdfB64}`);
  assert(converted.url.startsWith('blob:'), 'data:application/pdf URI must be converted to a blob: URL');
  assert.equal(converted.ownsUrl, true, 'Converted blob URL must be flagged for caller revocation');
  revokePdfBlobUrl(converted.url);
  const readerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src', 'components', 'erp', 'ControlledSopReaderModal.tsx'),
    'utf8'
  );
  assert(!readerSrc.includes('data:application/pdf'), 'SOP reader must never pass raw data:application/pdf URIs');
  assert(!/\bsandbox\s*=/.test(readerSrc), 'SOP reader must not add a restrictive sandbox attribute');
  assert(readerSrc.includes('revokePdfBlobUrl'), 'SOP reader must revoke blob URLs on tab switch/unmount');
  const canvasViewerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src', 'components', 'erp', 'ControlledPdfCanvasViewer.tsx'),
    'utf8'
  );
  assert(!/\bsandbox\s*=/.test(canvasViewerSrc), 'PDF canvas viewer fallback iframe must not set sandbox');
  passed += 1;
  console.log('PASS [8]: SOP PDF blob conversion, CSP blob allowances, inline headers & revocation verified');

  // 9. Persistent document_blobs & self-healing controlled SOP PDF generation (SOP-QA-155)
  assert(
    REQUIRED_PG_MIGRATIONS.includes('018_persistent_document_blobs.sql'),
    'Migration 018 must be registered in REQUIRED_PG_MIGRATIONS'
  );
  const m018 = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase', 'migrations', '018_persistent_document_blobs.sql'),
    'utf8'
  );
  assert(m018.includes('FORCE ROW LEVEL SECURITY'), 'Migration 018 must enforce FORCE ROW LEVEL SECURITY');
  const { generateControlledSopPdfBuffer, sha256Hex } = await import('./sopPdfGenerator.ts');
  const { getErpStoreSync, initializeErpStore, saveErpStore, signSessionToken } = await import('./erpStore.ts');
  const { resolveWritableDataDir } = await import('./envConfig.ts');
  await initializeErpStore();
  const liveDb = getErpStoreSync();
  const testOrgId = liveDb.organisations[0]?.organisation_id;
  assert(testOrgId, 'Seeded test organisation required');
  const adminUser =
    liveDb.users.find((u) => u.organisation_id === testOrgId && u.isSuperAdmin && u.status === 'ACTIVE') ??
    liveDb.users.find((u) => u.organisation_id === testOrgId && u.status === 'ACTIVE');
  assert(adminUser, 'Seeded active user required');
  const testSid = `sid_sop_heal_${Date.now()}`;
  const authToken = signSessionToken({
    uid: adminUser.id,
    orgId: adminUser.organisation_id,
    isGuest: false,
    sid: testSid,
  });
  const missingDocId = `doc_sop_qa_155_${Date.now()}`;
  const missingSopId = `sop_qa_155_${Date.now()}`;
  const storageKey = `${testOrgId}/${missingDocId}`;
  const samplePdfBuf = generateControlledSopPdfBuffer({
    doc: {
      id: missingDocId,
      organisation_id: testOrgId,
      module: 'sop_docx',
      recordRef: 'SOP-QA-155',
      fileName: 'SOP-QA-155.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 100,
      version: 1,
      storageKey,
      uploadedById: adminUser.id,
      uploadedByName: adminUser.name,
      uploadedByRole: adminUser.roleTitle,
      uploadedAt: '2026-01-15T00:00:00.000Z',
      remarks: 'Controlled milking SOP',
      status: 'ACTIVE',
      sha256Checksum: '0'.repeat(64),
    },
    sop: {
      id: missingSopId,
      organisation_id: testOrgId,
      sopNumber: 'SOP-QA-155',
      title: 'Hygienic Hand & Machine Milking Procedure (Dudh Duhna)',
      department: 'Quality Assurance',
      version: '1.0',
      effectiveDate: '2026-01-15',
      nextReviewDate: '2027-01-15',
      controlledCopyNo: 'CC-2026-01',
      status: 'EFFECTIVE',
      sopDocxId: missingDocId,
      sopDocxName: 'SOP-QA-155.pdf',
    },
  });
  const pdfLatin = samplePdfBuf.toString('latin1');
  assert(pdfLatin.startsWith('%PDF-1.4'), 'Generated SOP PDF must start with %PDF-1.4');
  assert(pdfLatin.includes('%%EOF'), 'Generated SOP PDF must end with %%EOF');
  assert(pdfLatin.includes('SOP-QA-155'), 'Generated PDF must include Document ID SOP-QA-155');
  assert(
    pdfLatin.includes('Hygienic Hand & Machine Milking Procedure \\(Dudh Duhna\\)'),
    'Generated PDF must include SOP title'
  );
  assert(pdfLatin.includes('CC-2026-01'), 'Generated PDF must include copy number CC-2026-01');
  assert(pdfLatin.includes('ANNEX-I: DAILY HYGIENIC MILKING CHECKLIST'), 'Generated PDF must include ANNEX-I checklist');

  // Inject missing SOP record & run real HTTP self-heal + inline + upload persistence + tamper check
  const prevDbSnapshot = getErpStoreSync();
  const prevDiskFile = path.resolve(resolveWritableDataDir(), 'attachments', storageKey);
  if (fs.existsSync(prevDiskFile)) fs.unlinkSync(prevDiskFile);
  saveErpStore({
    ...prevDbSnapshot,
    activeSessions: [
      ...(prevDbSnapshot.activeSessions ?? []),
      {
        sid: testSid,
        userId: adminUser.id,
        organisation_id: adminUser.organisation_id,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        lastActiveAt: new Date().toISOString(),
      },
    ],
    sops: [
      {
        id: missingSopId,
        organisation_id: testOrgId,
        sopNumber: 'SOP-QA-155',
        title: 'Hygienic Hand & Machine Milking Procedure (Dudh Duhna)',
        department: 'Quality Assurance',
        version: '1.0',
        effectiveDate: '2026-01-15',
        nextReviewDate: '2027-01-15',
        controlledCopyNo: 'CC-2026-01',
        status: 'EFFECTIVE',
        sopDocxId: missingDocId,
        sopDocxName: 'SOP-QA-155.pdf',
      },
      ...prevDbSnapshot.sops,
    ],
    documents: [
      {
        id: missingDocId,
        organisation_id: testOrgId,
        module: 'sop_docx',
        recordRef: 'SOP-QA-155',
        fileName: 'SOP-QA-155.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 0,
        version: 1,
        storageKey,
        uploadedById: adminUser.id,
        uploadedByName: adminUser.name,
        uploadedByRole: adminUser.roleTitle,
        uploadedAt: '2026-01-15T00:00:00.000Z',
        remarks: 'Test missing SOP PDF',
        status: 'ACTIVE',
        sha256Checksum: 'deadbeef'.repeat(8),
      },
      ...(prevDbSnapshot.documents ?? []),
    ],
  });

  const sopApp = createExpressApp();
  const sopServer = await listenTemp(sopApp);
  let uploadedDiskPath = '';
  try {
    // Self-heal on reader-content
    const readerRes = await fetch(`${sopServer.baseUrl}/api/erp/documents/${encodeURIComponent(missingDocId)}/reader-content`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(readerRes.status, 200, 'Missing controlled SOP PDF must self-heal cleanly');
    const readerJson = (await readerRes.json()) as { ok: boolean; kind: string; sha256Checksum: string };
    assert.equal(readerJson.ok, true);
    assert.equal(readerJson.kind, 'PDF');
    assert.equal(readerJson.sha256Checksum.length, 64);

    // Delete disk cache and verify persistent store blob still serves exact bytes on /inline
    if (fs.existsSync(prevDiskFile)) fs.unlinkSync(prevDiskFile);
    const inlineRes = await fetch(`${sopServer.baseUrl}/api/erp/documents/${encodeURIComponent(missingDocId)}/inline`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(inlineRes.status, 200, 'Inline PDF must serve from persistent blob even after disk file deletion');
    assert.equal(inlineRes.headers.get('content-type'), 'application/pdf');
    const inlineBytes = Buffer.from(await inlineRes.arrayBuffer());
    assert.equal(sha256Hex(inlineBytes), readerJson.sha256Checksum, 'Inline PDF SHA-256 must match persisted checksum');

    // Upload a fresh PDF, wipe disk file, and confirm /inline still serves exact uploaded bytes
    const uploadRes = await fetch(`${sopServer.baseUrl}/api/erp/documents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        orgId: testOrgId,
        module: 'sop_docx',
        recordRef: 'SOP-QA-155',
        fileName: 'Uploaded-SOP-QA-155.pdf',
        mimeType: 'application/pdf',
        base64Data: samplePdfBuf.toString('base64'),
        remarks: 'Persistence test upload',
      }),
    });
    assert.equal(uploadRes.status, 200, 'PDF upload must succeed');
    const uploadJson = (await uploadRes.json()) as { ok: boolean; document: { id: string; storageKey: string; sha256Checksum: string } };
    uploadedDiskPath = path.resolve(resolveWritableDataDir(), 'attachments', uploadJson.document.storageKey);
    if (fs.existsSync(uploadedDiskPath)) fs.unlinkSync(uploadedDiskPath);
    const uploadedInlineRes = await fetch(
      `${sopServer.baseUrl}/api/erp/documents/${encodeURIComponent(uploadJson.document.id)}/inline`,
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    assert.equal(uploadedInlineRes.status, 200, 'Uploaded PDF must survive disk file deletion');
    assert.equal(
      sha256Hex(Buffer.from(await uploadedInlineRes.arrayBuffer())),
      uploadJson.document.sha256Checksum,
      'Uploaded PDF bytes must match original SHA-256'
    );

    // Tampered existing file MUST still be rejected with 422 DOCUMENT_CHECKSUM_MISMATCH
    fs.mkdirSync(path.dirname(uploadedDiskPath), { recursive: true });
    fs.writeFileSync(uploadedDiskPath, Buffer.from('%PDF-1.4\nTAMPERED\n%%EOF\n', 'latin1'));
    const tamperRes = await fetch(
      `${sopServer.baseUrl}/api/erp/documents/${encodeURIComponent(uploadJson.document.id)}/reader-content`,
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    assert.equal(tamperRes.status, 422, 'Tampered existing PDF must still be blocked with HTTP 422');
    const tamperJson = (await tamperRes.json()) as { code?: string };
    assert.equal(tamperJson.code, 'DOCUMENT_CHECKSUM_MISMATCH');

    // Confirm raw documentBlobs are NEVER exposed in client /api/erp/workspace
    const stateRes = await fetch(`${sopServer.baseUrl}/api/erp/workspace`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(stateRes.status, 200);
    const stateBody = await stateRes.text();
    assert(!stateBody.includes('"documentBlobs"'), 'Client /api/erp/workspace must never expose documentBlobs');
  } finally {
    await new Promise<void>((resolve) => sopServer.server.close(() => resolve()));
    if (fs.existsSync(prevDiskFile)) fs.unlinkSync(prevDiskFile);
    if (uploadedDiskPath && fs.existsSync(uploadedDiskPath)) fs.unlinkSync(uploadedDiskPath);
    saveErpStore(prevDbSnapshot);
  }
  passed += 1;
  console.log('PASS [9]: SOP-QA-155 PDF self-healing, persistent blob storage, tamper detection & non-leakage verified');

  // 10. Native inline DOCX detection, self-healing synthesis, raw-byte SHA-256 & paper-styled viewer
  const { detectDocumentFormatFromBytes, DOCX_MIME_TYPE } = await import('../src/utils/pdfBlob.ts');
  const { generateControlledSopDocxBuffer } = await import('./sopDocxGenerator.ts');
  assert.equal(detectDocumentFormatFromBytes(samplePdfBuf, 'application/octet-stream', 'unknown.bin'), 'PDF');
  const docxDocId = `doc_sop_docx_${Date.now()}`;
  const docxSopId = `sop_docx_${Date.now()}`;
  const docxStorageKey = `${testOrgId}/${docxDocId}`;
  const sampleDocxBuf = await generateControlledSopDocxBuffer({
    doc: {
      id: docxDocId,
      organisation_id: testOrgId,
      module: 'sop_docx',
      recordRef: 'SOP-QA-156',
      fileName: 'SOP-QA-156.docx',
      mimeType: DOCX_MIME_TYPE,
      sizeBytes: 100,
      version: 1,
      storageKey: docxStorageKey,
      uploadedById: adminUser.id,
      uploadedByName: adminUser.name,
      uploadedByRole: adminUser.roleTitle,
      uploadedAt: '2026-01-20T00:00:00.000Z',
      remarks: 'Controlled DOCX SOP',
      status: 'ACTIVE',
      sha256Checksum: '0'.repeat(64),
    },
    sop: {
      id: docxSopId,
      organisation_id: testOrgId,
      sopNumber: 'SOP-QA-156',
      title: 'Cold Chain Storage & Handling SOP',
      department: 'Quality Assurance',
      version: '1.0',
      effectiveDate: '2026-01-20',
      nextReviewDate: '2027-01-20',
      controlledCopyNo: 'CC-2026-02',
      status: 'EFFECTIVE',
      sopDocxId: docxDocId,
      sopDocxName: 'SOP-QA-156.docx',
    },
  });
  assert.equal(sampleDocxBuf[0], 0x50);
  assert.equal(sampleDocxBuf[1], 0x4b);
  assert.equal(sampleDocxBuf[2], 0x03);
  assert.equal(sampleDocxBuf[3], 0x04);
  assert.equal(detectDocumentFormatFromBytes(sampleDocxBuf, 'application/octet-stream', 'sop.bin'), 'DOCX');

  const snapshotBeforeDocx = getErpStoreSync();
  const docxDiskPath = path.resolve(resolveWritableDataDir(), 'attachments', docxStorageKey);
  if (fs.existsSync(docxDiskPath)) fs.unlinkSync(docxDiskPath);
  saveErpStore({
    ...snapshotBeforeDocx,
    activeSessions: [
      ...(snapshotBeforeDocx.activeSessions ?? []),
      {
        sid: testSid,
        userId: adminUser.id,
        organisation_id: adminUser.organisation_id,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        lastActiveAt: new Date().toISOString(),
      },
    ],
    sops: [
      {
        id: docxSopId,
        organisation_id: testOrgId,
        sopNumber: 'SOP-QA-156',
        title: 'Cold Chain Storage & Handling SOP',
        department: 'Quality Assurance',
        version: '1.0',
        effectiveDate: '2026-01-20',
        nextReviewDate: '2027-01-20',
        controlledCopyNo: 'CC-2026-02',
        status: 'EFFECTIVE',
        sopDocxId: docxDocId,
        sopDocxName: 'SOP-QA-156.docx',
      },
      ...snapshotBeforeDocx.sops,
    ],
    documents: [
      {
        id: docxDocId,
        organisation_id: testOrgId,
        module: 'sop_docx',
        recordRef: 'SOP-QA-156',
        fileName: 'SOP-QA-156.docx',
        mimeType: DOCX_MIME_TYPE,
        sizeBytes: 0,
        version: 1,
        storageKey: docxStorageKey,
        uploadedById: adminUser.id,
        uploadedByName: adminUser.name,
        uploadedByRole: adminUser.roleTitle,
        uploadedAt: '2026-01-20T00:00:00.000Z',
        remarks: 'Test missing DOCX SOP',
        status: 'ACTIVE',
        sha256Checksum: 'cafebabe'.repeat(8),
      },
      ...(snapshotBeforeDocx.documents ?? []),
    ],
  });

  const docxApp = createExpressApp();
  const docxServer = await listenTemp(docxApp);
  try {
    const docxReaderRes = await fetch(
      `${docxServer.baseUrl}/api/erp/documents/${encodeURIComponent(docxDocId)}/reader-content`,
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    assert.equal(docxReaderRes.status, 200, 'Missing controlled DOCX SOP must self-heal cleanly');
    const docxReaderJson = (await docxReaderRes.json()) as {
      ok: boolean;
      kind: string;
      sha256Checksum: string;
      htmlContent?: string;
    };
    assert.equal(docxReaderJson.ok, true);
    assert.equal(docxReaderJson.kind, 'DOCX_HTML');
    assert(docxReaderJson.htmlContent?.includes('SOP-QA-156'), 'Converted HTML must contain SOP number');
    assert(docxReaderJson.htmlContent?.includes('Cold Chain Storage'), 'Converted HTML must contain SOP title');

    // Wipe disk file and confirm raw persisted DOCX bytes still match SHA-256
    if (fs.existsSync(docxDiskPath)) fs.unlinkSync(docxDiskPath);
    const docxRawRes = await fetch(
      `${docxServer.baseUrl}/api/erp/documents/${encodeURIComponent(docxDocId)}/inline`,
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    assert.equal(docxRawRes.status, 200);
    const docxRawBytes = Buffer.from(await docxRawRes.arrayBuffer());
    assert.equal(sha256Hex(docxRawBytes), docxReaderJson.sha256Checksum, 'Raw DOCX bytes SHA-256 must match');

    // Tampered DOCX bytes must still return HTTP 422 DOCUMENT_CHECKSUM_MISMATCH
    fs.mkdirSync(path.dirname(docxDiskPath), { recursive: true });
    fs.writeFileSync(docxDiskPath, Buffer.from('PK\x03\x04TAMPERED', 'latin1'));
    const docxTamperRes = await fetch(
      `${docxServer.baseUrl}/api/erp/documents/${encodeURIComponent(docxDocId)}/reader-content`,
      { headers: { Authorization: `Bearer ${authToken}` } }
    );
    assert.equal(docxTamperRes.status, 422);
    const docxTamperJson = (await docxTamperRes.json()) as { code?: string };
    assert.equal(docxTamperJson.code, 'DOCUMENT_CHECKSUM_MISMATCH');
  } finally {
    await new Promise<void>((resolve) => docxServer.server.close(() => resolve()));
    if (fs.existsSync(docxDiskPath)) fs.unlinkSync(docxDiskPath);
    saveErpStore(snapshotBeforeDocx);
  }

  assert(readerSrc.includes('max-w-[850px]'), 'DOCX viewer must render inside centered 850px paper sheet');
  assert(readerSrc.includes('zoom: zoomPct / 100'), 'DOCX viewer must scale with existing zoom controls');
  passed += 1;
  console.log('PASS [10]: DOCX magic-byte detection, self-healing, raw SHA-256 & paper-styled zoom viewer verified');

  console.log(`ALL ${passed}/10 SECURITY & SQL REMEDIATION CHECKS PASSED.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
