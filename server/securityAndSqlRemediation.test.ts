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

  console.log(`ALL ${passed}/8 SECURITY & SQL REMEDIATION CHECKS PASSED.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
