import assert from 'node:assert/strict';
import { createDemoSeedData, buildPrivilegesForRole } from '../src/data/erpDemoSeed.ts';
import type { ErpDatabaseState, ErpUser } from '../src/types/erp.ts';
import { hashSecret, verifyAuditTrailIntegrity } from './erpStore.ts';
import { ForbiddenError, executeServerErpMutation } from './erpMutations.ts';
import {
  CANONICAL_INTEGRATION_SPINE,
  FoundationGuardError,
  allocateTenantDocNumber,
  assertOptimisticVersion,
  assertTenantBoundary,
  authorizeEnterpriseAction,
  buildFoundationsStatusReport,
  decimalAdd,
  decimalMultiply,
  enqueueIntegrationEvent,
  getServerTimeSyncStatus,
  recordCentralApprovalDecision,
  transitionOutboxEvent,
  upsertFoundationConfig,
} from './foundationEngine.ts';
import { getPostgresReadinessStatus } from './pgAdapter.ts';

function makeUser(
  overrides: Partial<ErpUser> & Pick<ErpUser, 'id' | 'organisation_id' | 'name' | 'roleTemplate' | 'roleTitle'>
): ErpUser {
  return {
    department: 'Quality Assurance',
    status: 'ACTIVE',
    privileges: buildPrivilegesForRole(overrides.roleTemplate),
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function run() {
  const orgA = 'ORG-FOUND-A';
  const orgB = 'ORG-FOUND-B';
  const seed = createDemoSeedData();

  let db: ErpDatabaseState = {
    ...seed,
    organisations: [
      { ...seed.organisations[0], organisation_id: orgA, name: 'Plant A Pharma' },
      { ...seed.organisations[0], organisation_id: orgB, name: 'Plant B Biotech' },
    ],
    auditLogs: [],
    tenantNumberSequences: [],
    integrationOutbox: [],
    foundationApprovals: [],
    foundationConfigs: [],
  };

  const makerA = makeUser({
    id: 'u-maker-a',
    organisation_id: orgA,
    name: 'Maker A',
    roleTemplate: 'QA_QC_LEAD',
    roleTitle: 'QA Officer',
    passwordHash: hashSecret('MakerPass!123'),
  });
  const checkerA = makeUser({
    id: 'u-checker-a',
    organisation_id: orgA,
    name: 'Checker A',
    roleTemplate: 'DEPARTMENT_MANAGER',
    roleTitle: 'QA Manager',
    passwordHash: hashSecret('CheckerPass!123'),
  });
  const adminA = makeUser({
    id: 'u-admin-a',
    organisation_id: orgA,
    name: 'Admin A',
    roleTemplate: 'SUPER_ADMIN',
    roleTitle: 'Organisation Super Admin',
    isSuperAdmin: true,
    passwordHash: hashSecret('AdminPass!123'),
  });
  const userB = makeUser({
    id: 'u-user-b',
    organisation_id: orgB,
    name: 'User B',
    roleTemplate: 'SUPER_ADMIN',
    roleTitle: 'Org B Super Admin',
    isSuperAdmin: true,
  });

  // 1. Decimal exact math & optimistic concurrency
  assert.equal(decimalAdd([0.1, 0.2]), '0.3000');
  assert.equal(decimalMultiply('123.4567', '1.18', 4), '145.6789');
  assert.doesNotThrow(() => assertOptimisticVersion(2, 2, 'DOC-1'));
  assert.throws(
    () => assertOptimisticVersion(1, 2, 'DOC-1'),
    (e: unknown) => e instanceof FoundationGuardError && e.code === 'CONCURRENCY_CONFLICT' && e.statusCode === 409
  );
  console.log('PASS 1: Exact Decimal arithmetic & optimistic concurrency conflict guard');

  // 2. Strict tenant boundary isolation
  assert.doesNotThrow(() => assertTenantBoundary(adminA, orgA));
  assert.throws(
    () => assertTenantBoundary(adminA, orgB),
    (e: unknown) => e instanceof FoundationGuardError && e.code === 'TENANT_ISOLATION_VIOLATION' && e.statusCode === 403
  );
  assert.throws(
    () => assertTenantBoundary(userB, orgA),
    (e: unknown) => e instanceof FoundationGuardError && e.code === 'TENANT_ISOLATION_VIOLATION'
  );
  console.log('PASS 2: Strict Organisation_ID tenant boundary isolation');

  // 3. Organisation-specific unique sequential numbering
  const s1 = allocateTenantDocNumber(db, orgA, 'PO', 'PO', 2026, 5);
  db = s1.db;
  const s2 = allocateTenantDocNumber(db, orgA, 'PO', 'PO', 2026, 5);
  db = s2.db;
  const sB1 = allocateTenantDocNumber(db, orgB, 'PO', 'PO', 2026, 5);
  db = sB1.db;
  assert.equal(s1.docNumber, 'PO-2026-00001');
  assert.equal(s2.docNumber, 'PO-2026-00002');
  assert.equal(sB1.docNumber, 'PO-2026-00001');
  console.log('PASS 3: Org-scoped unique document numbering sequences');

  // 4. Centralized RBAC, reason capture, password re-auth, approval cap & Maker-Checker SoD
  assert.throws(
    () =>
      authorizeEnterpriseAction({
        actor: makerA,
        targetOrgId: orgA,
        moduleKey: 'qm',
        action: 'approve',
        makerUserIds: [makerA.id],
        enforceNoSelfApproval: true,
        requireReason: true,
        reason: 'Self approval attempt',
      }),
    (e: unknown) => e instanceof FoundationGuardError && e.code === 'SOD_SELF_APPROVAL_BLOCKED'
  );
  assert.throws(
    () =>
      authorizeEnterpriseAction({
        actor: checkerA,
        targetOrgId: orgA,
        moduleKey: 'qm',
        action: 'approve',
        requireReason: true,
        reason: 'ok',
      }),
    (e: unknown) => e instanceof FoundationGuardError && e.code === 'REASON_REQUIRED'
  );
  assert.throws(
    () =>
      authorizeEnterpriseAction({
        actor: checkerA,
        targetOrgId: orgA,
        moduleKey: 'fi',
        action: 'approve',
        amountInr: 500_000_000, // exceeds manager USD cap
      }),
    (e: unknown) => e instanceof FoundationGuardError && e.code === 'APPROVAL_CAP_EXCEEDED'
  );
  assert.throws(
    () =>
      authorizeEnterpriseAction({
        actor: checkerA,
        targetOrgId: orgA,
        moduleKey: 'qm',
        action: 'approve',
        requirePasswordReauth: true,
        confirmPassword: 'WrongPassword!',
      }),
    (e: unknown) => e instanceof FoundationGuardError && e.code === 'REAUTH_FAILED'
  );
  const apRes = recordCentralApprovalDecision({
    db,
    actor: checkerA,
    orgId: orgA,
    workflowId: 'WF_QC_LIMS_RELEASE',
    moduleKey: 'qm',
    recordId: 'qc-101',
    recordRef: 'QC-2026-0101',
    stage: 'FINAL_APPROVAL',
    decision: 'APPROVED',
    makerUserId: makerA.id,
    reason: 'All assay and dissolution specs verified within limits',
    requirePasswordReauth: true,
    confirmPassword: 'CheckerPass!123',
  });
  db = apRes.db;
  assert.equal(apRes.approval.decision, 'APPROVED');
  console.log('PASS 4: Centralized RBAC, SoD no-self-approval, cap check, reason capture & re-auth');

  // 5. Integration Outbox: idempotency, retry, dead-letter & version guard
  const ev1 = enqueueIntegrationEvent({
    db,
    actor: adminA,
    orgId: orgA,
    correlationId: 'PO-2026-00001',
    idempotencyKey: 'po-to-gate-001',
    sourceModule: 'MM',
    targetModule: 'GATE',
    eventType: 'PO_APPROVED',
    sourceDocRef: 'PO-2026-00001',
    maxAttempts: 2,
  });
  db = ev1.db;
  assert.equal(ev1.duplicate, false);
  const evDup = enqueueIntegrationEvent({
    db,
    actor: adminA,
    orgId: orgA,
    correlationId: 'PO-2026-00001',
    idempotencyKey: 'po-to-gate-001',
    sourceModule: 'MM',
    targetModule: 'GATE',
    eventType: 'PO_APPROVED',
    sourceDocRef: 'PO-2026-00001',
  });
  assert.equal(evDup.duplicate, true);
  assert.equal(evDup.event.eventId, ev1.event.eventId);

  const fail1 = transitionOutboxEvent({
    db,
    actor: adminA,
    orgId: orgA,
    eventId: ev1.event.eventId,
    outcome: 'FAILED',
    errorMessage: 'Network timeout',
    expectedVersion: 1,
  });
  db = fail1.db;
  assert.equal(fail1.event.status, 'FAILED');
  assert.equal(fail1.event.rowVersion, 2);

  assert.throws(
    () =>
      transitionOutboxEvent({
        db,
        actor: adminA,
        orgId: orgA,
        eventId: ev1.event.eventId,
        outcome: 'DELIVERED',
        expectedVersion: 1,
      }),
    (e: unknown) => e instanceof FoundationGuardError && e.code === 'CONCURRENCY_CONFLICT'
  );

  const fail2 = transitionOutboxEvent({
    db,
    actor: adminA,
    orgId: orgA,
    eventId: ev1.event.eventId,
    outcome: 'FAILED',
    errorMessage: 'Downstream unavailable',
    expectedVersion: 2,
  });
  db = fail2.db;
  assert.equal(fail2.event.status, 'DEAD_LETTER');
  console.log('PASS 5: Integration outbox idempotency, retry backoff, concurrency & dead-letter');

  // 6. Org-scoped configuration engine with versioning & reason capture
  const cfg1 = upsertFoundationConfig({
    db,
    actor: adminA,
    orgId: orgA,
    configKey: 'po_dual_approval_threshold',
    category: 'APPROVAL_MATRIX',
    configValueJson: { thresholdInr: 100000 },
    enabled: true,
    reasonForChange: 'Annual finance governance policy update',
  });
  db = cfg1.db;
  assert.equal(cfg1.record.rowVersion, 1);
  const cfg2 = upsertFoundationConfig({
    db,
    actor: adminA,
    orgId: orgA,
    configKey: 'po_dual_approval_threshold',
    category: 'APPROVAL_MATRIX',
    configValueJson: { thresholdInr: 150000 },
    enabled: true,
    reasonForChange: 'Revised board threshold FY26',
    expectedVersion: 1,
  });
  db = cfg2.db;
  assert.equal(cfg2.record.rowVersion, 2);
  assert.throws(
    () =>
      upsertFoundationConfig({
        db,
        actor: userB,
        orgId: orgA,
        configKey: 'po_dual_approval_threshold',
        category: 'APPROVAL_MATRIX',
        configValueJson: { thresholdInr: 1 },
        enabled: true,
        reasonForChange: 'Cross tenant hijack attempt',
      }),
    (e: unknown) => e instanceof FoundationGuardError && e.code === 'TENANT_ISOLATION_VIOLATION'
  );
  console.log('PASS 6: Versioned org-scoped configuration engine & cross-tenant block');

  // 7. Append-only lock blocks override delete on foundationApprovals & integrationOutbox
  const root = makeUser({
    id: 'u-root',
    organisation_id: orgA,
    name: 'Root Admin',
    roleTemplate: 'SUPER_SUPER_DEVELOPER',
    roleTitle: 'Super-Super Admin',
    isSuperDeveloper: true,
  });
  assert.throws(
    () =>
      executeServerErpMutation({
        db,
        user: root,
        orgId: orgA,
        actionName: 'superAdminOverrideDelete',
        payload: { collection: 'foundationApprovals', recordId: apRes.approval.id },
      }),
    ForbiddenError
  );
  assert.throws(
    () =>
      executeServerErpMutation({
        db,
        user: root,
        orgId: orgA,
        actionName: 'superAdminOverrideDelete',
        payload: { collection: 'integrationOutbox', recordId: ev1.event.id },
      }),
    ForbiddenError
  );
  console.log('PASS 7: Append-only protection on approvals and integration outbox');

  // 8. Immutable hash-chained audit verification, tamper detection & time-sync status
  const intact = verifyAuditTrailIntegrity(db.auditLogs);
  assert.equal(intact.ok, true);
  assert.ok(intact.chainedEntries >= 5);
  const tamperedLogs = db.auditLogs.map((l, i) => (i === 0 ? { ...l, newValue: 'TAMPERED' } : l));
  const tampered = verifyAuditTrailIntegrity(tamperedLogs);
  assert.equal(tampered.ok, false);
  assert.ok(tampered.tamperedIds.length >= 1);
  const ts = getServerTimeSyncStatus();
  assert.ok(ts.serverUtcIso.endsWith('Z'));
  console.log('PASS 8: Hash-chained audit integrity verification, tamper detection & time-sync status');

  // 9. Consolidated Five-Foundation status report & 10 migrations registered (001-010)
  const pg = getPostgresReadinessStatus();
  assert.ok(pg.requiredMigrations.length >= 10);
  assert.ok(pg.requiredMigrations.includes('010_root_admin_security_mfa.sql'));
  const report = buildFoundationsStatusReport(db, orgA);
  assert.equal(report.foundations.length, 5);
  assert.equal(CANONICAL_INTEGRATION_SPINE.length, 11);
  assert.ok(report.pendingExternalRequirements.some((p) => p.key === 'DATABASE_URL'));
  assert.ok(report.pendingExternalRequirements.some((p) => p.key === 'NTP_SERVER_HOST'));
  console.log('PASS 9: Consolidated 5-foundation readiness report & 10 migrations registered');

  console.log('ALL_ENTERPRISE_FOUNDATIONS_TESTS_PASSED');
}

run();
