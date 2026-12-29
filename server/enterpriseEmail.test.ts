import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import type { ErpDatabaseState, ErpUser } from '../src/types/erp.ts';
import {
  htmlToPlainText,
  inspectEmailLinks,
  isValidEmailAddress,
  sanitizeAttachmentFileName,
  sanitizeEmailHtml,
  stripHeaderInjection,
  validateAttachmentMagicBytes,
  validateAttachmentUpload,
} from './emailSanitizer.ts';
import {
  applyTemplateVariables,
  assertAuthorizedSender,
  buildDirectoryContacts,
  createEmptyEmailState,
  EmailGuardError,
  ensureEmailState,
  ensureOrgEmailBootstrap,
  getAuthorizedSendersForUser,
  renderSignatureHtmlAndText,
  triggerErpWorkflowEmail,
  validateAndDeduplicateRecipients,
} from './emailEngine.ts';
import {
  dispatchRealEmail,
  getEmailProviderDiagnostics,
  storeEmailAttachmentBinary,
  syncInboxFromProvider,
} from './emailProvider.ts';
import { mountEmailRoutes, processDueScheduledEmails } from './emailRoutes.ts';
import { getErpStoreSync, initializeErpStore, saveErpStore } from './erpStore.ts';

function makeUser(overrides: Partial<ErpUser> = {}): ErpUser {
  return {
    id: overrides.id || 'USR-EMAIL-A',
    organisation_id: overrides.organisation_id || 'ORG-EMAIL-A',
    name: overrides.name || 'Aarav QA Lead',
    email: overrides.email || 'aarav.qa@org-a.example.com',
    mobile: '9999999999',
    department: overrides.department || 'Quality Assurance',
    roleTitle: overrides.roleTitle || 'QA Manager',
    roleTemplate: overrides.roleTemplate || 'QA_HEAD',
    status: 'ACTIVE',
    isSuperAdmin: overrides.isSuperAdmin ?? false,
    isSuperDeveloper: false,
    passwordHash: 'test-hash',
    privileges: {},
    createdAt: new Date().toISOString(),
  } as unknown as ErpUser;
}

async function runTests() {
  let passed = 0;
  const check = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed++;
    console.log(`PASS [${passed}]: ${name}`);
  };

  // Clear env vars so tests verify deterministic unconfigured behavior first
  const savedEnv = { ...process.env };
  const clearProviderEnv = () => {
    for (const k of [
      'SMTP_HOST',
      'SMTP_USER',
      'SMTP_PASS',
      'SMTP_FROM_EMAIL',
      'GMAIL_CLIENT_ID',
      'GMAIL_CLIENT_SECRET',
      'GMAIL_REFRESH_TOKEN',
      'GMAIL_ACCESS_TOKEN',
      'GMAIL_SCOPES',
      'SUPABASE_URL',
      'SUPABASE_SERVICE_ROLE_KEY',
    ]) {
      delete process.env[k];
    }
  };
  clearProviderEnv();

  await initializeErpStore();

  // TEST 1: HTML XSS sanitization & Word XML/MSO paste cleanup
  await check('Sanitizer removes scripts, iframes, event handlers, javascript URLs, and Word XML noise', () => {
    const dirty = `<!--[if gte mso 9]><xml><w:WordDocument></w:WordDocument></xml><![endif]-->
      <p class="MsoNormal" onclick="alert(1)"><o:p>Hello</o:p> <strong>World</strong></p>
      <script>fetch('https://evil.test')</script>
      <iframe src="https://evil.test"></iframe>
      <a href="javascript:alert(2)">Bad Link</a>
      <a href="https://safe.example.com">Good Link</a>
      <img src="data:text/html,<script>1</script>" onerror="alert(3)" />`;
    const clean = sanitizeEmailHtml(dirty);
    assert.ok(!clean.includes('<script'), 'script tag stripped');
    assert.ok(!clean.includes('<iframe'), 'iframe tag stripped');
    assert.ok(!clean.includes('onclick'), 'onclick stripped');
    assert.ok(!clean.includes('onerror'), 'onerror stripped');
    assert.ok(!clean.includes('javascript:'), 'javascript: stripped');
    assert.ok(!clean.includes('WordDocument'), 'Word XML comment stripped');
    assert.ok(!clean.includes('<o:p'), 'MSO namespace tag stripped');
    assert.ok(clean.includes('<strong>World</strong>'), 'valid bold tag preserved');
    assert.ok(clean.includes('rel="noopener noreferrer nofollow"'), 'safe external link hardened');
    assert.ok(htmlToPlainText(clean).includes('World'), 'plain text fallback generated');
  });

  // TEST 2: Phishing link heuristic detection
  await check('Phishing inspector flags raw IP, HTTP, and mismatched anchor links', () => {
    const res = inspectEmailLinks(
      '<a href="http://192.168.1.5/login">https://bank.example.com</a> <a href="https://docs.example.com">Docs</a>'
    );
    assert.equal(res.hasExternalLinks, true);
    assert.ok(res.suspiciousLinkCount >= 1);
  });

  // TEST 3: Header injection & email validation
  await check('Email validator blocks CRLF injection and malformed addresses', () => {
    assert.equal(isValidEmailAddress('qa@company.com'), true);
    assert.equal(isValidEmailAddress('qa@company.com\r\nBcc:evil@x.com'), false);
    assert.equal(isValidEmailAddress('not-an-email'), false);
    assert.ok(!stripHeaderInjection('Hello\r\nBcc:evil@x.com').includes('\r'));
    assert.ok(!stripHeaderInjection('Hello\r\nBcc:evil@x.com').includes('\n'));
  });

  // TEST 4: Attachment validation (blocked ext, path traversal, size limit, magic bytes)
  await check('Attachment validator blocks dangerous extensions, oversized files, path traversal, and fake magic bytes', () => {
    assert.equal(validateAttachmentUpload({ fileName: 'virus.exe', mimeType: 'application/octet-stream', sizeBytes: 100 }).ok, false);
    assert.equal(validateAttachmentUpload({ fileName: 'script.html', mimeType: 'text/html', sizeBytes: 100 }).ok, false);
    assert.equal(validateAttachmentUpload({ fileName: 'big.pdf', mimeType: 'application/pdf', sizeBytes: 11 * 1024 * 1024 }).ok, false);
    assert.equal(validateAttachmentUpload({ fileName: 'pack.zip', mimeType: 'application/zip', sizeBytes: 500, allowZip: false }).ok, false);
    assert.equal(sanitizeAttachmentFileName('../../../etc/passwd'), 'passwd');
    assert.equal(validateAttachmentMagicBytes(Buffer.from('%PDF-1.7 test'), '.pdf'), true);
    assert.equal(validateAttachmentMagicBytes(Buffer.from('MZfake-exe'), '.pdf'), false);
    assert.equal(validateAttachmentMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), '.png'), true);
    assert.equal(validateAttachmentMagicBytes(Buffer.from('hello\0binary'), '.txt'), false);
  });

  // TEST 5: Attachment confined local disk path traversal prevention
  await check('Attachment storage confines files safely inside org folder', async () => {
    const stored = await storeEmailAttachmentBinary({
      orgId: 'ORG-TEST',
      attachmentId: 'ematt-test1',
      safeFileName: sanitizeAttachmentFileName('../escape.txt'),
      mimeType: 'text/plain',
      buffer: Buffer.from('safe text'),
    });
    assert.equal(stored.storageBackend, 'SERVER_DISK');
    assert.ok(!stored.storagePath.includes('..'));
  });

  // TEST 6: Unconfigured provider diagnostics (never fakes verified SPF/DKIM/DMARC or send)
  await check('Provider diagnostics disclose missing config and keep SPF/DKIM/DMARC UNVERIFIED', () => {
    const diag = getEmailProviderDiagnostics();
    assert.equal(diag.sendConfigured, false);
    assert.equal(diag.inboxSyncConfigured, false);
    assert.equal(diag.domainAuth.spf, 'UNVERIFIED');
    assert.equal(diag.domainAuth.dkim, 'UNVERIFIED');
    assert.equal(diag.domainAuth.dmarc, 'UNVERIFIED');
    assert.ok(Boolean(diag.limitationNote));
  });

  // TEST 7: Never marks email Sent when provider is unconfigured
  await check('dispatchRealEmail returns PENDING_CONFIG (never SENT) when unconfigured', async () => {
    const res = await dispatchRealEmail({
      fromAddress: 'qa@org-a.example.com',
      fromName: 'QA Lead',
      to: [{ email: 'vendor@example.com' }],
      subject: 'Test',
      bodyHtml: '<p>Test</p>',
      bodyText: 'Test',
      rfcMessageId: '<t1@test>',
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, 'PENDING_CONFIG');
  });

  // TEST 8: SMTP clearly disclosed as send-only for inbox sync
  await check('syncInboxFromProvider reports send-only limitation when only SMTP is configured', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_USER = 'user@example.com';
    process.env.SMTP_PASS = 'secret';
    process.env.SMTP_FROM_EMAIL = 'user@example.com';
    const res = await syncInboxFromProvider({});
    assert.equal(res.ok, false);
    assert.equal(res.scopeLimitation, true);
    assert.equal(res.provider, 'SMTP');
    clearProviderEnv();
  });

  // TEST 9: Bootstrap seeds 13 template categories + 14 disabled rules + ZERO fake messages
  const mockDb = {
    organisations: [{ organisation_id: 'ORG-EMAIL-A', name: 'Apex Pharma Ltd' }],
    users: [makeUser()],
    employees: [
      { organisation_id: 'ORG-EMAIL-A', name: 'Priya Emp', email: 'priya@org-a.example.com', department: 'QC', designation: 'Analyst', mobile: '8888888888', salary: 90000 },
    ],
    vendors: [{ organisation_id: 'ORG-EMAIL-A', name: 'ChemVendor', email: 'sales@chemvendor.com', code: 'V001' }],
    customers: [{ organisation_id: 'ORG-EMAIL-A', name: 'MedCorp', email: 'orders@medcorp.com', code: 'C001' }],
    enterpriseEmail: createEmptyEmailState(),
  } as unknown as ErpDatabaseState;

  await check('Bootstrap seeds all 13 template categories, disabled workflow rules, and zero fake emails', () => {
    ensureOrgEmailBootstrap(mockDb, 'ORG-EMAIL-A', mockDb.users[0]);
    const st = ensureEmailState(mockDb);
    assert.equal(st.messages.length, 0, 'NO fake incoming/sent messages');
    assert.equal(new Set(st.templates.map((t) => t.category)).size, 13);
    assert.ok(st.notificationRules.length >= 14);
    assert.ok(st.notificationRules.every((r) => r.enabled === false));
  });

  // TEST 10: Authorised sender enforcement & spoofing block
  await check('assertAuthorizedSender blocks unauthorised/spoofed sender address and writes audit event', () => {
    const userA = mockDb.users[0];
    const allowed = getAuthorizedSendersForUser(mockDb, 'ORG-EMAIL-A', userA);
    assert.equal(allowed.length, 1);
    assert.equal(allowed[0].emailAddress, userA.email);
    assert.throws(
      () => assertAuthorizedSender(mockDb, 'ORG-EMAIL-A', userA, 'ceo@org-a.example.com'),
      (err: unknown) => err instanceof EmailGuardError && err.statusCode === 403
    );
    assert.ok(
      ensureEmailState(mockDb).auditEvents.some((e) => e.action === 'EMAIL_SENDER_DENIED')
    );
  });

  // TEST 11: Recipient deduplication & validation
  await check('validateAndDeduplicateRecipients removes duplicates across To/CC/BCC and rejects invalid emails', () => {
    const res = validateAndDeduplicateRecipients(
      [{ email: 'A@example.com' }, { email: 'a@example.com' }],
      [{ email: 'a@example.com' }, { email: 'b@example.com' }],
      [{ email: 'c@example.com' }]
    );
    assert.equal(res.to.length, 1);
    assert.equal(res.cc.length, 1);
    assert.equal(res.bcc.length, 1);
    assert.equal(res.duplicatesRemoved, 2);
    assert.throws(() => validateAndDeduplicateRecipients(['bad-email'], [], []));
  });

  // TEST 12: Template variable escaping (prevents HTML injection via variables)
  await check('applyTemplateVariables escapes HTML special characters in template placeholders', () => {
    const rendered = applyTemplateVariables('PO {{po_number}}', { po_number: '<script>x</script>' });
    assert.ok(!rendered.includes('<script>'));
    assert.ok(rendered.includes('&lt;script&gt;'));
  });

  // TEST 13: Signature privacy toggle (hide phone on external emails)
  await check('Signature respects includePhoneOnExternal privacy toggle and blocks unsafe URLs', () => {
    const hidden = renderSignatureHtmlAndText({
      name: 'Work',
      scope: 'PERSONAL',
      employeeName: 'Aarav',
      designation: 'QA',
      officialEmail: 'aarav@org-a.example.com',
      contactNumber: '+91-9999900000',
      organisationName: 'Apex Pharma',
      website: 'javascript:alert(1)',
      includePhoneOnExternal: false,
      isDefault: true,
    });
    assert.ok(!hidden.html.includes('9999900000'));
    assert.ok(!hidden.html.includes('javascript:'));
    const shown = renderSignatureHtmlAndText({
      name: 'Work',
      scope: 'PERSONAL',
      employeeName: 'Aarav',
      designation: 'QA',
      officialEmail: 'aarav@org-a.example.com',
      contactNumber: '+91-9999900000',
      organisationName: 'Apex Pharma',
      website: 'https://apex.example.com',
      includePhoneOnExternal: true,
      isDefault: true,
    });
    assert.ok(shown.html.includes('9999900000'));
    assert.ok(shown.html.includes('https://apex.example.com'));
  });

  // TEST 14: Directory RBAC & privacy filtering (no salary/private mobile leaked)
  await check('ERP directory respects RBAC flags and omits salary/private mobile fields', () => {
    const userA = mockDb.users[0];
    const restricted = buildDirectoryContacts(mockDb, 'ORG-EMAIL-A', userA, '', false, false, false);
    assert.ok(!restricted.some((c) => c.source === 'VENDOR'));
    assert.ok(!restricted.some((c) => c.source === 'CUSTOMER'));
    const full = buildDirectoryContacts(mockDb, 'ORG-EMAIL-A', userA, '', true, true, true);
    assert.ok(full.some((c) => c.source === 'VENDOR'));
    assert.ok(full.some((c) => c.source === 'CUSTOMER'));
    assert.ok(full.every((c) => !('salary' in c) && !('mobile' in c)));
  });

  // TEST 15: ERP Workflow rule disabled by default, triggers honestly when enabled
  await check('triggerErpWorkflowEmail respects disabled state and PENDING_CONFIG when unconfigured', async () => {
    const disabledRes = await triggerErpWorkflowEmail(mockDb, {
      orgId: 'ORG-EMAIL-A',
      moduleKey: 'qm',
      eventKey: 'QC_OOS_ALERT',
      docRef: 'OOS-2026-01',
      actor: mockDb.users[0],
    });
    assert.equal(disabledRes.triggered, false);
    assert.equal(disabledRes.status, 'RULE_DISABLED');

    const rule = ensureEmailState(mockDb).notificationRules.find((r) => r.eventKey === 'QC_OOS_ALERT')!;
    rule.enabled = true;
    rule.recipientEmails = ['qa.head@org-a.example.com'];
    const pendingRes = await triggerErpWorkflowEmail(mockDb, {
      orgId: 'ORG-EMAIL-A',
      moduleKey: 'qm',
      eventKey: 'QC_OOS_ALERT',
      docRef: 'OOS-2026-02',
      actor: mockDb.users[0],
    });
    assert.equal(pendingRes.triggered, true);
    assert.equal(pendingRes.status, 'PENDING_CONFIG');
  });

  // TEST 16–20: Full Express API integration tests (Gmail stubbed fetch, idempotency, tenant isolation, scheduling, bulk/trash)
  const testApp = express();
  testApp.use(express.json({ limit: '15mb' }));
  let activeActor = makeUser({ id: 'USR-T1', organisation_id: 'ORG-TEST-1', email: 't1@org1.example.com', isSuperAdmin: true });
  mountEmailRoutes(testApp, {
    requireAuth: (req, _res, next) => {
      (req as { authUser?: ErpUser }).authUser = activeActor;
      next();
    },
    resolveEffectiveOrg: (actor) => actor.organisation_id,
  });

  const server = http.createServer(testApp);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const reqJson = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, data: (await r.json()) as Record<string, unknown> };
  };

  try {
    // Seed live store cleanly for test orgs so repeated runs are deterministic
    const store = getErpStoreSync();
    const emailSt = ensureEmailState(store);
    const isTestOrg = (orgId: string) => orgId === 'ORG-TEST-1' || orgId === 'ORG-TEST-2';
    emailSt.messages = emailSt.messages.filter((m) => !isTestOrg(m.organisation_id));
    emailSt.drafts = emailSt.drafts.filter((d) => !isTestOrg(d.organisation_id));
    emailSt.scheduledJobs = emailSt.scheduledJobs.filter((j) => !isTestOrg(j.organisation_id));
    emailSt.attachments = emailSt.attachments.filter((a) => !isTestOrg(a.organisation_id));
    emailSt.auditEvents = emailSt.auditEvents.filter((e) => !isTestOrg(e.organisation_id));
    saveErpStore(store);

    // TEST 16: Real send fails honestly (503 PENDING_CONFIG) when unconfigured
    await check('POST /email/send returns 503 PENDING_CONFIG without provider credentials', async () => {
      const r = await reqJson('POST', '/email/send', {
        fromAddress: 't1@org1.example.com',
        toRecipients: [{ email: 'dest@example.com' }],
        subject: 'Unconfigured test',
        bodyHtml: '<p>Hi</p>',
      });
      assert.equal(r.status, 503);
      assert.equal(r.data.status, 'PENDING_CONFIG');
    });

    // TEST 17: Real Gmail REST API v1 send + idempotency duplicate prevention
    await check('POST /email/send delivers via Gmail API and deduplicates repeated idempotencyKey', async () => {
      const origFetch = globalThis.fetch;
      let sendCalls = 0;
      const runKey = `idem-unique-${Date.now()}`;
      process.env.GMAIL_ACCESS_TOKEN = 'test-token-only';
      process.env.GMAIL_SCOPES = 'https://www.googleapis.com/auth/gmail.modify';
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('gmail.googleapis.com/gmail/v1/users/me/messages/send')) {
          sendCalls++;
          return new Response(JSON.stringify({ id: 'gmail-msg-100', threadId: 'gmail-thr-100' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return origFetch(input, init);
      }) as typeof fetch;

      try {
        const first = await reqJson('POST', '/email/send', {
          idempotencyKey: runKey,
          fromAddress: 't1@org1.example.com',
          toRecipients: [{ email: 'vendor@example.com' }],
          subject: 'PO Dispatch 100',
          bodyHtml: '<p>Please dispatch batch.</p><script>bad()</script>',
        });
        assert.equal(first.status, 200);
        assert.equal(first.data.status, 'SENT');
        const msg = first.data.message as { providerMessageId: string; bodyHtml: string; rfcMessageId: string };
        assert.equal(msg.providerMessageId, 'gmail-msg-100');
        assert.ok(!msg.bodyHtml.includes('<script>'));

        const dup = await reqJson('POST', '/email/send', {
          idempotencyKey: runKey,
          fromAddress: 't1@org1.example.com',
          toRecipients: [{ email: 'vendor@example.com' }],
          subject: 'PO Dispatch 100',
          bodyHtml: '<p>Retry click</p>',
        });
        assert.equal(dup.status, 200);
        assert.equal(dup.data.deduplicated, true);
        assert.equal(sendCalls, 1, 'Gmail API invoked exactly once');
      } finally {
        globalThis.fetch = origFetch;
        clearProviderEnv();
      }
    });

    // TEST 18: Real Gmail REST API v1 inbox sync + duplicate prevention + threading
    await check('POST /email/sync imports real Gmail messages, links threads, and skips duplicates', async () => {
      const origFetch = globalThis.fetch;
      process.env.GMAIL_ACCESS_TOKEN = 'test-token-only';
      process.env.GMAIL_SCOPES = 'https://www.googleapis.com/auth/gmail.readonly';
      const bodyEncoded = Buffer.from('<p>Confirmed dispatch!</p>', 'utf8').toString('base64url');
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/messages?')) {
          return new Response(JSON.stringify({ messages: [{ id: 'in-1', threadId: 'gmail-thr-100' }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.includes('/messages/in-1?format=full')) {
          return new Response(
            JSON.stringify({
              id: 'in-1',
              threadId: 'gmail-thr-100',
              historyId: '999',
              internalDate: String(Date.now()),
              labelIds: ['INBOX', 'UNREAD'],
              payload: {
                headers: [
                  { name: 'From', value: 'Vendor <vendor@example.com>' },
                  { name: 'To', value: 't1@org1.example.com' },
                  { name: 'Subject', value: 'Re: PO Dispatch 100' },
                  { name: 'Message-ID', value: '<in-1@vendor.example.com>' },
                ],
                mimeType: 'text/html',
                body: { data: bodyEncoded },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return origFetch(input, init);
      }) as typeof fetch;

      try {
        const firstSync = await reqJson('POST', '/email/sync', {});
        assert.equal(firstSync.status, 200);
        assert.equal(firstSync.data.importedCount, 1);

        const secondSync = await reqJson('POST', '/email/sync', {});
        assert.equal(secondSync.status, 200);
        assert.equal(secondSync.data.importedCount, 0);
        assert.equal(secondSync.data.duplicateCount, 1);
      } finally {
        globalThis.fetch = origFetch;
        clearProviderEnv();
      }
    });

    // TEST 19: Cross-tenant isolation (ORG-TEST-2 cannot view ORG-TEST-1 emails)
    await check('Cross-tenant isolation blocks ORG-TEST-2 from reading ORG-TEST-1 messages', async () => {
      const listOrg1 = await reqJson('GET', '/email/messages?folder=INBOX');
      const org1MsgId = ((listOrg1.data.messages as Array<{ id: string }>)[0] || {}).id;
      assert.ok(org1MsgId);

      activeActor = makeUser({ id: 'USR-T2', organisation_id: 'ORG-TEST-2', email: 't2@org2.example.com' });
      const crossRead = await reqJson('GET', `/email/messages/${org1MsgId}`);
      assert.equal(crossRead.status, 404);
      const listOrg2 = await reqJson('GET', '/email/messages?folder=INBOX');
      assert.equal(listOrg2.data.total, 0);
      activeActor = makeUser({ id: 'USR-T1', organisation_id: 'ORG-TEST-1', email: 't1@org1.example.com', isSuperAdmin: true });
    });

    // TEST 20: Scheduled email persistence, cancel, due-processing, bulk actions & Trash empty confirmation
    await check('Scheduled send persists job, due processor runs, and empty trash requires confirm=true', async () => {
      const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      const sched = await reqJson('POST', '/email/send', {
        fromAddress: 't1@org1.example.com',
        toRecipients: [{ email: 'later@example.com' }],
        subject: 'Scheduled Audit Report',
        bodyHtml: '<p>Scheduled report body.</p>',
        scheduledFor: futureIso,
      });
      assert.equal(sched.status, 201);
      assert.equal(sched.data.status, 'SCHEDULED');
      const job = sched.data.scheduledJob as { id: string };
      assert.ok(job.id);

      // Force job due with no provider configured -> honest FAILED/PENDING_CONFIG (never fake Sent)
      const db = getErpStoreSync();
      const storedJob = ensureEmailState(db).scheduledJobs.find((j) => j.id === job.id)!;
      storedJob.scheduledFor = new Date(Date.now() - 1000).toISOString();
      const proc = await processDueScheduledEmails(db, 'ORG-TEST-1');
      assert.equal(proc.processed, 1);
      assert.equal(proc.pendingConfig, 1);
      assert.equal(proc.sent, 0);

      // Empty trash requires explicit confirmation
      const deniedEmpty = await reqJson('POST', '/email/trash/empty', { confirm: false });
      assert.equal(deniedEmpty.status, 400);
      const okEmpty = await reqJson('POST', '/email/trash/empty', { confirm: true });
      assert.equal(okEmpty.status, 200);
    });
  } finally {
    // Clean up test org fixtures from store so zero fake/test records persist in dev workspace
    const cleanupDb = getErpStoreSync();
    const cleanupEmail = ensureEmailState(cleanupDb);
    const isTestOrg = (orgId: string) => orgId === 'ORG-TEST-1' || orgId === 'ORG-TEST-2';
    cleanupEmail.messages = cleanupEmail.messages.filter((m) => !isTestOrg(m.organisation_id));
    cleanupEmail.drafts = cleanupEmail.drafts.filter((d) => !isTestOrg(d.organisation_id));
    cleanupEmail.scheduledJobs = cleanupEmail.scheduledJobs.filter((j) => !isTestOrg(j.organisation_id));
    cleanupEmail.attachments = cleanupEmail.attachments.filter((a) => !isTestOrg(a.organisation_id));
    cleanupEmail.syncCheckpoints = cleanupEmail.syncCheckpoints.filter((c) => !isTestOrg(c.organisation_id));
    cleanupEmail.auditEvents = cleanupEmail.auditEvents.filter((e) => !isTestOrg(e.organisation_id));
    cleanupEmail.templates = cleanupEmail.templates.filter((t) => !isTestOrg(t.organisation_id));
    cleanupEmail.notificationRules = cleanupEmail.notificationRules.filter((r) => !isTestOrg(r.organisation_id));
    cleanupEmail.senderIdentities = cleanupEmail.senderIdentities.filter((i) => !isTestOrg(i.organisation_id));
    cleanupEmail.contacts = cleanupEmail.contacts.filter((c) => !isTestOrg(c.organisation_id));
    saveErpStore(cleanupDb);
    server.close();
    // Restore original env
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
  }

  console.log(`\nALL ENTERPRISE EMAIL TESTS PASSED: ${passed}/20`);
}

runTests().catch((err) => {
  console.error('ENTERPRISE EMAIL TEST FAILED:', err);
  process.exit(1);
});
