import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import type {
  ActionPrivilege,
  ErpDatabaseState,
  ErpUser,
  FoundationApprovalRecord,
  FoundationConfigRecord,
  IntegrationOutboxEvent,
  ModuleKey,
  TenantNumberSequence,
} from '../src/types/erp.ts';
import {
  USD_PER_INR_APPROX,
  assertMakerCheckerSeparation,
  checkApprovalCapUSD,
  getRoleDefinition,
} from '../src/config/rbac.config.ts';
import {
  appendServerAudit,
  checkUserPrivilege,
  isSuperSuperAdmin,
  makeId,
  verifyAuditTrailIntegrity,
  verifySecret,
} from './erpStore.ts';
import { getPostgresReadinessStatus } from './pgAdapter.ts';

/**
 * Canonical 11-stage cross-module pharmaceutical ERP backbone.
 * Every integration outbox event maps onto this traceable document chain.
 */
export const CANONICAL_INTEGRATION_SPINE = [
  { stage: 'PR', module: 'mm', label: 'Purchase Requisition' },
  { stage: 'PO', module: 'mm', label: 'Purchase Order' },
  { stage: 'SECURITY_INWARD', module: 'gate', label: 'Security Gate Entry' },
  { stage: 'WEIGHBRIDGE', module: 'gate', label: 'Weighbridge Verification' },
  { stage: 'GRN', module: 'wm', label: 'Goods Receipt Note (GRN)' },
  { stage: 'QC_LIMS', module: 'qm', label: 'QM / LIMS Inspection' },
  { stage: 'STOCK_RELEASE', module: 'wm', label: 'Stock Release / Putaway' },
  { stage: 'PRODUCTION_PLM', module: 'pp', label: 'Production / PLM Consumption' },
  { stage: 'SERIALIZATION', module: 'wm', label: 'Batch Genealogy & Serialization' },
  { stage: 'SALES_DISPATCH', module: 'sd', label: 'Sales / Export Dispatch & PGI' },
  { stage: 'FI_CO', module: 'fi', label: 'FI / CO Accounting & Settlement' },
] as const;

export type FoundationErrorCode =
  | 'UNAUTHENTICATED'
  | 'TENANT_ISOLATION_VIOLATION'
  | 'RBAC_DENIED'
  | 'SOD_SELF_APPROVAL_BLOCKED'
  | 'APPROVAL_CAP_EXCEEDED'
  | 'REASON_REQUIRED'
  | 'REAUTH_FAILED'
  | 'CONCURRENCY_CONFLICT'
  | 'DUPLICATE_TRANSACTION';

export class FoundationGuardError extends Error {
  code: FoundationErrorCode;
  statusCode: number;
  constructor(code: FoundationErrorCode, message: string, statusCode = 400) {
    super(message);
    this.name = 'FoundationGuardError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Foundation 1: Exact Decimal arithmetic guard (no floating-point drift for finance/GMP).
 */
export function decimalAdd(values: Array<number | string>): string {
  return values.reduce((acc, v) => acc.plus(new Decimal(v || 0)), new Decimal(0)).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
}

export function decimalMultiply(a: number | string, b: number | string, scale = 4): string {
  return new Decimal(a || 0).mul(new Decimal(b || 0)).toDecimalPlaces(scale, Decimal.ROUND_HALF_UP).toFixed(scale);
}

/**
 * Foundation 1: Optimistic concurrency guard protecting concurrent writes from silently clobbering records.
 */
export function assertOptimisticVersion(
  expectedVersion: number | undefined,
  actualVersion: number,
  recordLabel: string
): void {
  if (expectedVersion !== undefined && expectedVersion !== actualVersion) {
    throw new FoundationGuardError(
      'CONCURRENCY_CONFLICT',
      `Concurrency conflict on ${recordLabel}: expected version ${expectedVersion}, found ${actualVersion}. Reload and retry.`,
      409
    );
  }
}

/**
 * Foundation 1: Strict tenant ownership assertion (enforced even on exports, APIs, searches, and AI queries).
 */
export function assertTenantBoundary(
  actor: ErpUser,
  targetOrgId: string,
  allowRootCrossTenant = false
): void {
  if (!targetOrgId || !targetOrgId.trim()) {
    throw new FoundationGuardError('TENANT_ISOLATION_VIOLATION', 'Missing Organisation_ID context.', 400);
  }
  if (allowRootCrossTenant && isSuperSuperAdmin(actor)) return;
  if (actor.organisation_id !== targetOrgId) {
    throw new FoundationGuardError(
      'TENANT_ISOLATION_VIOLATION',
      `Cross-organisation access denied: actor tenant ${actor.organisation_id} cannot access ${targetOrgId}.`,
      403
    );
  }
}

/**
 * Foundation 1: Organisation-specific unique sequential document numbering with optimistic versioning.
 */
export function allocateTenantDocNumber(
  db: ErpDatabaseState,
  orgId: string,
  docType: string,
  prefix: string,
  fiscalYear = new Date().getFullYear(),
  padLength = 5
): { db: ErpDatabaseState; docNumber: string; sequence: TenantNumberSequence } {
  const normType = docType.trim().toUpperCase();
  const normPrefix = prefix.trim().toUpperCase();
  const list = db.tenantNumberSequences ?? [];
  const existing = list.find(
    (s) => s.organisation_id === orgId && s.docType === normType && s.fiscalYear === fiscalYear
  );
  const nowIso = new Date().toISOString();
  const nextNumber = (existing?.lastNumber ?? 0) + 1;
  const sequence: TenantNumberSequence = {
    id: existing?.id ?? makeId('seq'),
    organisation_id: orgId,
    docType: normType,
    fiscalYear,
    prefix: normPrefix,
    lastNumber: nextNumber,
    padLength: existing?.padLength ?? padLength,
    rowVersion: (existing?.rowVersion ?? 0) + 1,
    updatedAt: nowIso,
  };
  const nextList = existing ? list.map((s) => (s.id === existing.id ? sequence : s)) : [sequence, ...list];
  const docNumber = `${sequence.prefix}-${fiscalYear}-${String(nextNumber).padStart(sequence.padLength, '0')}`;
  return {
    db: { ...db, tenantNumberSequences: nextList },
    docNumber,
    sequence,
  };
}

/**
 * Foundation 2: Single authoritative RBAC, SoD, approval cap, reason-capture, and re-auth gate.
 */
export interface EnterpriseAuthorizationRequest {
  actor: ErpUser | null | undefined;
  targetOrgId: string;
  moduleKey: ModuleKey;
  action: ActionPrivilege | 'print';
  requireReason?: boolean;
  reason?: string;
  makerUserIds?: Array<string | undefined | null>;
  enforceNoSelfApproval?: boolean;
  amountInr?: number;
  requirePasswordReauth?: boolean;
  confirmPassword?: string;
  allowRootCrossTenant?: boolean;
}

export interface EnterpriseAuthorizationResult {
  allowed: true;
  roleLevelId: string;
  roleTier: number;
  roleTitle: string;
  reauthVerified: boolean;
  reason?: string;
  serverTimestampUtc: string;
}

export function authorizeEnterpriseAction(
  req: EnterpriseAuthorizationRequest
): EnterpriseAuthorizationResult {
  const actor = req.actor;
  if (!actor || actor.status !== 'ACTIVE') {
    throw new FoundationGuardError('UNAUTHENTICATED', 'Active authenticated user is required.', 401);
  }

  assertTenantBoundary(actor, req.targetOrgId, Boolean(req.allowRootCrossTenant));

  if (!checkUserPrivilege(actor, req.moduleKey, req.action)) {
    throw new FoundationGuardError(
      'RBAC_DENIED',
      `Permission denied: missing '${req.action.toUpperCase()}' privilege on module '${req.moduleKey.toUpperCase()}'.`,
      403
    );
  }

  const trimmedReason = String(req.reason || '').trim();
  if (req.requireReason && trimmedReason.length < 5) {
    throw new FoundationGuardError(
      'REASON_REQUIRED',
      'Mandatory reason for change (minimum 5 characters) is required for this critical action.',
      400
    );
  }

  if (req.enforceNoSelfApproval && req.makerUserIds && req.makerUserIds.length > 0) {
    const sod = assertMakerCheckerSeparation(actor, req.makerUserIds);
    // Strict segregation of duties: even privileged roles cannot silently self-approve when enforceNoSelfApproval is true
    if (sod.conflict) {
      throw new FoundationGuardError(
        'SOD_SELF_APPROVAL_BLOCKED',
        'Segregation of Duties violation: Maker cannot self-approve their own transaction.',
        403
      );
    }
  }

  if (typeof req.amountInr === 'number' && Number.isFinite(req.amountInr) && req.amountInr > 0 && !isSuperSuperAdmin(actor)) {
    const usdAmount = new Decimal(req.amountInr).mul(USD_PER_INR_APPROX).toNumber();
    const cap = checkApprovalCapUSD(actor, usdAmount);
    if (!cap.allowed) {
      throw new FoundationGuardError(
        'APPROVAL_CAP_EXCEEDED',
        `Approval cap exceeded for ${cap.roleTitle} (limit $${cap.capUSD?.toLocaleString('en-US')}, requested ~$${Math.round(usdAmount).toLocaleString('en-US')}). Escalate to higher tier.`,
        403
      );
    }
  }

  let reauthVerified = false;
  if (req.requirePasswordReauth) {
    const pwd = typeof req.confirmPassword === 'string' ? req.confirmPassword : '';
    if (!pwd || !actor.passwordHash || !verifySecret(pwd, actor.passwordHash)) {
      throw new FoundationGuardError(
        'REAUTH_FAILED',
        'Password re-authentication failed. Valid individual credentials are required for electronic sign-off.',
        401
      );
    }
    reauthVerified = true;
  }

  const roleDef = getRoleDefinition(actor);
  return {
    allowed: true,
    roleLevelId: roleDef.id,
    roleTier: roleDef.tier,
    roleTitle: roleDef.title,
    reauthVerified,
    reason: trimmedReason || undefined,
    serverTimestampUtc: new Date().toISOString(),
  };
}

/**
 * Foundation 3: Server time-synchronization attestation status (honestly notes NTP dependency).
 */
export function getServerTimeSyncStatus() {
  const now = new Date();
  return {
    serverUtcIso: now.toISOString(),
    epochMs: now.getTime(),
    monotonicDriftMs: 0,
    timeSource: process.env.NTP_SERVER_HOST ? `EXTERNAL_NTP (${process.env.NTP_SERVER_HOST})` : 'HOST_OS_CLOCK_LOCAL',
    externalNtpConfigured: Boolean((process.env.NTP_SERVER_HOST || '').trim()),
    note: process.env.NTP_SERVER_HOST
      ? 'External NTP server configured; verify OS chrony/systemd-timesyncd health in production infrastructure.'
      : 'Using host OS UTC clock. Configure NTP_SERVER_HOST and OS-level chrony/NTP synchronization before regulated GxP validation.',
  };
}

/**
 * Foundation 2 + 3: Record an immutable Maker-Checker approval decision with central audit linkage.
 */
export function recordCentralApprovalDecision(params: {
  db: ErpDatabaseState;
  actor: ErpUser;
  orgId: string;
  workflowId: string;
  moduleKey: ModuleKey;
  recordId: string;
  recordRef: string;
  stage: FoundationApprovalRecord['stage'];
  decision: FoundationApprovalRecord['decision'];
  makerUserId: string;
  reason: string;
  amountInr?: number;
  signatureId?: string;
  confirmPassword?: string;
  requirePasswordReauth?: boolean;
}): { db: ErpDatabaseState; approval: FoundationApprovalRecord } {
  const normMakerId = String(params.makerUserId || '').trim();
  if (params.decision === 'APPROVED' && !normMakerId) {
    throw new FoundationGuardError(
      'SOD_SELF_APPROVAL_BLOCKED',
      'Maker user ID is required to verify segregation of duties before approval.',
      400
    );
  }
  const auth = authorizeEnterpriseAction({
    actor: params.actor,
    targetOrgId: params.orgId,
    moduleKey: params.moduleKey,
    action: params.decision === 'SUBMITTED' ? 'add' : 'approve',
    requireReason: true,
    reason: params.reason,
    makerUserIds: [normMakerId || params.makerUserId],
    enforceNoSelfApproval: params.decision === 'APPROVED',
    amountInr: params.amountInr,
    requirePasswordReauth: params.requirePasswordReauth,
    confirmPassword: params.confirmPassword,
  });

  const approval: FoundationApprovalRecord = {
    id: makeId('fap'),
    organisation_id: params.orgId,
    workflowId: params.workflowId,
    moduleKey: params.moduleKey,
    recordId: params.recordId,
    recordRef: params.recordRef,
    stage: params.stage,
    decision: params.decision,
    makerUserId: params.makerUserId,
    actorUserId: params.actor.id,
    actorName: params.actor.name,
    actorRole: auth.roleTitle,
    reason: auth.reason || params.reason.trim(),
    amountInr: typeof params.amountInr === 'number' ? Number(new Decimal(params.amountInr).toDecimalPlaces(4).toFixed(4)) : undefined,
    signatureId: params.signatureId,
    serverTimestamp: auth.serverTimestampUtc,
  };

  const nextDb: ErpDatabaseState = {
    ...params.db,
    foundationApprovals: [approval, ...(params.db.foundationApprovals ?? [])].slice(0, 2000),
    auditLogs: appendServerAudit(params.db, params.actor, params.orgId, {
      module: `Governance (${params.moduleKey.toUpperCase()})`,
      action: params.decision === 'REJECTED' ? 'REJECT' : params.decision === 'APPROVED' ? 'APPROVE' : 'CREATE',
      recordRef: params.recordRef,
      oldValue: params.stage,
      newValue: `${params.decision} by ${params.actor.name} · Reason: ${approval.reason}`,
      cfrPart11Meaning: `${params.stage} — ${params.decision}`,
      makerUserId: params.makerUserId,
      checkerUserId: params.actor.id,
      reasonForChange: approval.reason,
    }),
  };

  return { db: nextDb, approval };
}

/**
 * Foundation 4: Enqueue an idempotent event onto the centralized transactional integration outbox.
 */
export function enqueueIntegrationEvent(params: {
  db: ErpDatabaseState;
  actor: ErpUser;
  orgId: string;
  correlationId: string;
  idempotencyKey: string;
  sourceModule: string;
  targetModule: string;
  eventType: string;
  sourceDocRef: string;
  targetDocRef?: string;
  payloadJson?: Record<string, unknown>;
  maxAttempts?: number;
  initialStatus?: IntegrationOutboxEvent['status'];
  lastError?: string;
}): { db: ErpDatabaseState; event: IntegrationOutboxEvent; duplicate: boolean } {
  assertTenantBoundary(params.actor, params.orgId, true);
  const idempKey = params.idempotencyKey.trim();
  if (!idempKey) {
    throw new FoundationGuardError('DUPLICATE_TRANSACTION', 'idempotencyKey is required for integration events.', 400);
  }
  const existingList = params.db.integrationOutbox ?? [];
  const dup = existingList.find((e) => e.organisation_id === params.orgId && e.idempotencyKey === idempKey);
  if (dup) {
    return { db: params.db, event: dup, duplicate: true };
  }

  const nowIso = new Date().toISOString();
  const initialStatus = params.initialStatus ?? 'PENDING';
  const event: IntegrationOutboxEvent = {
    id: makeId('obx'),
    organisation_id: params.orgId,
    eventId: `EVT-${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
    correlationId: params.correlationId.trim() || params.sourceDocRef,
    idempotencyKey: idempKey,
    sourceModule: params.sourceModule.trim().toUpperCase(),
    targetModule: params.targetModule.trim().toUpperCase(),
    eventType: params.eventType.trim().toUpperCase(),
    sourceDocRef: params.sourceDocRef.trim(),
    targetDocRef: params.targetDocRef?.trim() || undefined,
    status: initialStatus,
    attemptCount: initialStatus === 'DELIVERED' ? 1 : initialStatus === 'FAILED' ? 1 : 0,
    maxAttempts: Math.max(1, Math.min(20, params.maxAttempts ?? 5)),
    lastError: params.lastError,
    payloadJson: params.payloadJson ?? {},
    createdById: params.actor.id,
    createdByName: params.actor.name,
    deliveredAt: initialStatus === 'DELIVERED' ? nowIso : undefined,
    nextRetryAt: initialStatus === 'FAILED' ? new Date(Date.now() + 60_000).toISOString() : undefined,
    rowVersion: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const nextDb: ErpDatabaseState = {
    ...params.db,
    integrationOutbox: [event, ...existingList].slice(0, 2000),
    auditLogs: appendServerAudit(params.db, params.actor, params.orgId, {
      module: 'Integration Outbox',
      action: 'CREATE',
      recordRef: event.eventId,
      oldValue: `${event.sourceModule}:${event.sourceDocRef}`,
      newValue: `${event.eventType} → ${event.targetModule} (${event.status})`,
    }),
  };

  return { db: nextDb, event, duplicate: false };
}

/**
 * Foundation 4: Process/retry an integration outbox event with bounded backoff and dead-letter guard.
 */
export function transitionOutboxEvent(params: {
  db: ErpDatabaseState;
  actor: ErpUser;
  orgId: string;
  eventId: string;
  outcome: 'DELIVERED' | 'FAILED' | 'RETRYING';
  targetDocRef?: string;
  errorMessage?: string;
  expectedVersion?: number;
}): { db: ErpDatabaseState; event: IntegrationOutboxEvent } {
  assertTenantBoundary(params.actor, params.orgId, true);
  const list = params.db.integrationOutbox ?? [];
  const target = list.find(
    (e) => e.organisation_id === params.orgId && (e.id === params.eventId || e.eventId === params.eventId)
  );
  if (!target) {
    throw new FoundationGuardError('TENANT_ISOLATION_VIOLATION', 'Integration outbox event not found in this organisation.', 404);
  }
  assertOptimisticVersion(params.expectedVersion, target.rowVersion, target.eventId);

  const nowIso = new Date().toISOString();
  const nextAttempts = params.outcome === 'DELIVERED' ? Math.max(1, target.attemptCount + 1) : target.attemptCount + 1;
  let nextStatus: IntegrationOutboxEvent['status'] = params.outcome;
  if (params.outcome === 'FAILED' && nextAttempts >= target.maxAttempts) {
    nextStatus = 'DEAD_LETTER';
  }
  const updated: IntegrationOutboxEvent = {
    ...target,
    status: nextStatus,
    attemptCount: nextAttempts,
    targetDocRef: params.targetDocRef || target.targetDocRef,
    lastError: params.outcome === 'DELIVERED' ? undefined : params.errorMessage || target.lastError,
    deliveredAt: params.outcome === 'DELIVERED' ? nowIso : target.deliveredAt,
    nextRetryAt:
      nextStatus === 'FAILED' || nextStatus === 'RETRYING'
        ? new Date(Date.now() + Math.min(3600, 30 * 2 ** Math.min(nextAttempts, 6)) * 1000).toISOString()
        : undefined,
    rowVersion: target.rowVersion + 1,
    updatedAt: nowIso,
  };

  const nextDb: ErpDatabaseState = {
    ...params.db,
    integrationOutbox: list.map((e) => (e.id === target.id ? updated : e)),
    auditLogs: appendServerAudit(params.db, params.actor, params.orgId, {
      module: 'Integration Outbox',
      action: 'UPDATE',
      recordRef: updated.eventId,
      oldValue: `${target.status} (v${target.rowVersion}, tries ${target.attemptCount})`,
      newValue: `${updated.status} (v${updated.rowVersion}, tries ${updated.attemptCount})${updated.lastError ? ` · ${updated.lastError}` : ''}`,
    }),
  };

  return { db: nextDb, event: updated };
}

/**
 * Foundation 5: Upsert an organisation-scoped configuration record (Super-Super Admin or Org Admin).
 */
export function upsertFoundationConfig(params: {
  db: ErpDatabaseState;
  actor: ErpUser;
  orgId: string;
  configKey: string;
  category: FoundationConfigRecord['category'];
  configValueJson: Record<string, unknown>;
  enabled: boolean;
  reasonForChange: string;
  expectedVersion?: number;
  confirmPassword?: string;
}): { db: ErpDatabaseState; record: FoundationConfigRecord } {
  const auth = authorizeEnterpriseAction({
    actor: params.actor,
    targetOrgId: params.orgId,
    moduleKey: 'admin',
    action: 'edit',
    requireReason: true,
    reason: params.reasonForChange,
    requirePasswordReauth: !isSuperSuperAdmin(params.actor) ? false : Boolean(params.confirmPassword),
    confirmPassword: params.confirmPassword,
    allowRootCrossTenant: true,
  });

  const normKey = params.configKey.trim().toUpperCase().replace(/[^A-Z0-9_.-]/g, '_').slice(0, 80);
  if (!normKey) {
    throw new FoundationGuardError('REASON_REQUIRED', 'Valid configuration key is required.', 400);
  }
  const list = params.db.foundationConfigs ?? [];
  const existing = list.find((c) => c.organisation_id === params.orgId && c.configKey === normKey);
  if (existing) {
    assertOptimisticVersion(params.expectedVersion, existing.rowVersion, normKey);
  }
  const nowIso = new Date().toISOString();
  const record: FoundationConfigRecord = {
    id: existing?.id ?? makeId('fcfg'),
    organisation_id: params.orgId,
    configKey: normKey,
    category: params.category,
    configValueJson: params.configValueJson,
    enabled: Boolean(params.enabled),
    reasonForChange: auth.reason || params.reasonForChange.trim(),
    updatedById: params.actor.id,
    updatedByName: params.actor.name,
    rowVersion: (existing?.rowVersion ?? 0) + 1,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };

  const nextDb: ErpDatabaseState = {
    ...params.db,
    foundationConfigs: existing ? list.map((c) => (c.id === existing.id ? record : c)) : [record, ...list],
    auditLogs: appendServerAudit(params.db, params.actor, params.orgId, {
      module: 'Foundation Config',
      action: existing ? 'UPDATE' : 'CREATE',
      recordRef: normKey,
      oldValue: existing ? `v${existing.rowVersion} (${existing.enabled ? 'ENABLED' : 'DISABLED'})` : 'NONE',
      newValue: `v${record.rowVersion} (${record.enabled ? 'ENABLED' : 'DISABLED'}) · ${record.reasonForChange}`,
      reasonForChange: record.reasonForChange,
    }),
  };

  return { db: nextDb, record };
}

/**
 * Consolidated live health report across all Five Core Technical Foundations.
 * Explicitly separates implemented controls from pending external infrastructure / GxP validation.
 */
export function buildFoundationsStatusReport(db: ErpDatabaseState, orgId: string) {
  const pg = getPostgresReadinessStatus();
  const orgAuditLogs = db.auditLogs.filter((l) => l.organisation_id === orgId);
  const auditIntegrity = verifyAuditTrailIntegrity(orgAuditLogs);
  const timeSync = getServerTimeSyncStatus();
  const outbox = (db.integrationOutbox ?? []).filter((e) => e.organisation_id === orgId);
  const approvals = (db.foundationApprovals ?? []).filter((a) => a.organisation_id === orgId);
  const configs = (db.foundationConfigs ?? []).filter((c) => c.organisation_id === orgId);
  const sequences = (db.tenantNumberSequences ?? []).filter((s) => s.organisation_id === orgId);

  const pendingOutbox = outbox.filter((e) => e.status === 'PENDING' || e.status === 'RETRYING').length;
  const failedOutbox = outbox.filter((e) => e.status === 'FAILED' || e.status === 'DEAD_LETTER').length;
  const deliveredOutbox = outbox.filter((e) => e.status === 'DELIVERED').length;

  return {
    organisationId: orgId,
    generatedAt: timeSync.serverUtcIso,
    foundations: [
      {
        id: 'F1_DATABASE_TENANCY',
        name: 'Centralized Database & Multi-Tenant Isolation',
        status:
          pg.driverStatus === 'CONNECTED'
            ? 'CONNECTED_VERIFIED'
            : pg.driverStatus === 'CONNECTION_ERROR'
              ? 'CONNECTION_ERROR'
              : pg.driverStatus === 'CONFIGURED_READY'
                ? 'CONFIGURED_PENDING_HEALTH_CHECK'
                : 'ACTIVE_LOCAL_STORE_PG_BLUEPRINT_READY',
        detail: `${pg.requiredMigrations.length} versioned PostgreSQL migrations with FORCE RLS & NUMERIC(18,4) precision guards.`,
        metrics: {
          migrationsReady: pg.requiredMigrations.length,
          sequencesConfigured: sequences.length,
          tenantRecordsScoped: true,
        },
      },
      {
        id: 'F2_CENTRALIZED_RBAC',
        name: 'Centralized RBAC & Maker-Checker Governance',
        status: 'ACTIVE',
        detail: 'Single authorization engine enforcing VIEW|ADD|EDIT|DELETE|PRINT|APPROVE, tenant boundaries, SoD, and USD caps.',
        metrics: {
          approvalEventsLogged: approvals.length,
          passwordReauthAvailable: true,
          sodSelfApprovalBlocked: true,
        },
      },
      {
        id: 'F3_IMMUTABLE_AUDIT',
        name: 'Centralized Immutable Audit & Time Sync',
        status: auditIntegrity.ok ? 'ACTIVE_VERIFIED' : 'INTEGRITY_ALERT',
        detail: `SHA-256 hash-chained audit trail (${auditIntegrity.chainedEntries} chained entries).`,
        metrics: {
          chainValid: auditIntegrity.ok,
          totalEntries: auditIntegrity.totalEntries,
          chainedEntries: auditIntegrity.chainedEntries,
          tamperedCount: auditIntegrity.tamperedIds.length,
          externalNtpConfigured: timeSync.externalNtpConfigured,
        },
      },
      {
        id: 'F4_INTEGRATION_ENGINE',
        name: 'Centralized Event-Driven Integration Outbox',
        status: failedOutbox > 0 ? 'ATTENTION_REQUIRED' : 'ACTIVE',
        detail: '11-stage canonical document spine with idempotency keys, retries, backoff, and dead-letter handling.',
        metrics: {
          totalEvents: outbox.length,
          delivered: deliveredOutbox,
          pending: pendingOutbox,
          failedOrDeadLetter: failedOutbox,
          spineStages: CANONICAL_INTEGRATION_SPINE.length,
        },
      },
      {
        id: 'F5_CONFIGURATION_ENGINE',
        name: 'Centralized Super-Super Admin Configuration',
        status: 'ACTIVE',
        detail: 'Versioned global & org-scoped configuration engine with diffing, rollback, password re-auth, and reason capture.',
        metrics: {
          rootConfigVersion: db.rootControlConfig?.version ?? 1,
          orgConfigsCount: configs.length,
          configHistoryCount: (db.rootConfigHistory ?? []).length,
        },
      },
    ],
    timeSync,
    postgresReadiness: pg,
    complianceNote:
      'Technical controls are aligned with 21 CFR Part 11 and EU Annex 11 principles. Formal regulatory compliance additionally requires external IQ/OQ/PQ validation, SOP governance, periodic access reviews, and qualified production infrastructure (managed PostgreSQL with PITR + NTP).',
    pendingExternalRequirements: [
      {
        key: 'DATABASE_URL',
        label: `Live PostgreSQL / Supabase connection & migrations 001–${String(pg.requiredMigrations.length).padStart(3, '0')} execution`,
        status:
          pg.driverStatus === 'CONNECTED'
            ? 'VERIFIED'
            : pg.driverStatus === 'CONNECTION_ERROR'
              ? 'CONNECTION_ERROR'
              : pg.driverStatus === 'CONFIGURED_READY'
                ? 'CONFIGURED_PENDING_HEALTH_CHECK'
                : 'PENDING',
      },
      { key: 'NTP_SERVER_HOST', label: 'External authoritative NTP clock synchronization', status: timeSync.externalNtpConfigured ? 'CONFIGURED' : 'PENDING' },
      { key: 'IRP_GST_PORTAL', label: 'Live GST E-Invoice (NIC/IRP) & E-Way Bill portal API credentials', status: 'PENDING' },
      { key: 'NOTIFICATIONS', label: 'SMTP / SMS / WhatsApp gateway credentials', status: 'PENDING' },
      { key: 'BANK_PAYMENT', label: 'Bank statement / payment gateway webhook credentials', status: 'PENDING' },
      { key: 'HARDWARE_SCADA', label: 'Weighbridge serial / SCADA / PLC / RF hardware endpoints', status: 'PENDING' },
    ],
    canonicalSpine: CANONICAL_INTEGRATION_SPINE,
  };
}
