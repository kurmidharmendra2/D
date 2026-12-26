import type { NextFunction, Request, Response, Router } from 'express';
import type { ErpUser, FoundationConfigRecord } from '../src/types/erp.ts';
import {
  checkUserPrivilege,
  getErpStoreSync,
  isSuperSuperAdmin,
  saveErpStore,
  verifyAuditTrailIntegrity,
} from './erpStore.ts';
import {
  FoundationGuardError,
  allocateTenantDocNumber,
  buildFoundationsStatusReport,
  enqueueIntegrationEvent,
  getServerTimeSyncStatus,
  recordCentralApprovalDecision,
  transitionOutboxEvent,
  upsertFoundationConfig,
} from './foundationEngine.ts';

interface AuthedRequest extends Request {
  authUser?: ErpUser;
}

export interface FoundationRouteDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  resolveEffectiveOrg: (actor: ErpUser, requestedOrgId?: string) => string;
}

function handleFoundationError(res: Response, err: unknown) {
  if (err instanceof FoundationGuardError) {
    res.status(err.statusCode).json({ ok: false, code: err.code, error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected foundation error.';
  res.status(500).json({ ok: false, error: msg });
}

/**
 * Mounts standardized REST APIs for the Five Core Enterprise Technical Foundations:
 *   - GET  /api/foundations/status
 *   - GET  /api/foundations/time-sync
 *   - GET  /api/foundations/audit-export (strictly tenant-scoped, read-only)
 *   - GET  /api/foundations/outbox
 *   - POST /api/foundations/outbox/enqueue
 *   - POST /api/foundations/outbox/:eventId/retry
 *   - GET  /api/foundations/sequences
 *   - POST /api/foundations/sequences/allocate
 *   - GET  /api/foundations/approvals
 *   - POST /api/foundations/approvals/decide
 *   - GET  /api/foundations/configs
 *   - PUT  /api/foundations/configs
 */
export function mountFoundationRoutes(router: Router, deps: FoundationRouteDeps): void {
  const { requireAuth, resolveEffectiveOrg } = deps;

  const requireAdminOrRoot = (actor: ErpUser, res: Response): boolean => {
    if (isSuperSuperAdmin(actor) || actor.isSuperAdmin || checkUserPrivilege(actor, 'admin', 'view')) {
      return true;
    }
    res.status(403).json({ ok: false, error: 'Access denied: Admin or Super-Super Admin privilege required.' });
    return false;
  };

  // Consolidated 5-foundation health & honest external-dependency report
  router.get('/foundations/status', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requireAdminOrRoot(actor, res)) return;
    const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
    const db = getErpStoreSync();
    res.json({ ok: true, ...buildFoundationsStatusReport(db, orgId) });
  });

  // Server time-sync attestation endpoint
  router.get('/foundations/time-sync', requireAuth, (_req: AuthedRequest, res) => {
    res.json({ ok: true, timeSync: getServerTimeSyncStatus() });
  });

  // Strictly tenant-isolated immutable audit export (with live chain verification)
  router.get('/foundations/audit-export', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requireAdminOrRoot(actor, res)) return;
    const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
    const moduleFilter = String(req.query.module || '').trim().toLowerCase();
    const limit = Math.max(1, Math.min(1000, Number(req.query.limit) || 250));
    const db = getErpStoreSync();
    const tenantLogs = db.auditLogs.filter((l) => l.organisation_id === orgId);
    const filtered = moduleFilter
      ? tenantLogs.filter((l) => l.module.toLowerCase().includes(moduleFilter))
      : tenantLogs;
    const integrity = verifyAuditTrailIntegrity(tenantLogs);
    res.json({
      ok: true,
      organisationId: orgId,
      integrity,
      count: filtered.slice(0, limit).length,
      entries: filtered.slice(0, limit),
    });
  });

  // Centralized Integration Outbox: list events (tenant-scoped)
  router.get('/foundations/outbox', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requireAdminOrRoot(actor, res)) return;
    const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
    const statusFilter = String(req.query.status || '').trim().toUpperCase();
    const corrFilter = String(req.query.correlationId || '').trim();
    const db = getErpStoreSync();
    let events = (db.integrationOutbox ?? []).filter((e) => e.organisation_id === orgId);
    if (statusFilter) events = events.filter((e) => e.status === statusFilter);
    if (corrFilter) events = events.filter((e) => e.correlationId === corrFilter);
    res.json({ ok: true, organisationId: orgId, events: events.slice(0, 200) });
  });

  // Enqueue idempotent cross-module integration event
  router.post('/foundations/outbox/enqueue', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requireAdminOrRoot(actor, res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const db = getErpStoreSync();
      const sourceModule = String(req.body?.sourceModule || '').trim();
      const targetModule = String(req.body?.targetModule || '').trim();
      const eventType = String(req.body?.eventType || '').trim();
      const sourceDocRef = String(req.body?.sourceDocRef || '').trim();
      const idempotencyKey = String(req.body?.idempotencyKey || '').trim();
      if (!sourceModule || !targetModule || !eventType || !sourceDocRef || !idempotencyKey) {
        res.status(400).json({
          ok: false,
          error: 'sourceModule, targetModule, eventType, sourceDocRef, and idempotencyKey are required.',
        });
        return;
      }
      const result = enqueueIntegrationEvent({
        db,
        actor,
        orgId,
        correlationId: String(req.body?.correlationId || sourceDocRef),
        idempotencyKey,
        sourceModule,
        targetModule,
        eventType,
        sourceDocRef,
        targetDocRef: req.body?.targetDocRef ? String(req.body.targetDocRef) : undefined,
        payloadJson: req.body?.payloadJson && typeof req.body.payloadJson === 'object' ? req.body.payloadJson : {},
      });
      if (!result.duplicate) saveErpStore(result.db);
      res.status(result.duplicate ? 200 : 201).json({
        ok: true,
        duplicate: result.duplicate,
        event: result.event,
      });
    } catch (err) {
      handleFoundationError(res, err);
    }
  });

  // Retry or mark outcome on an outbox event with optimistic concurrency check
  router.post('/foundations/outbox/:eventId/retry', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requireAdminOrRoot(actor, res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const outcomeRaw = String(req.body?.outcome || 'RETRYING').toUpperCase();
      const outcome = (['DELIVERED', 'FAILED', 'RETRYING'].includes(outcomeRaw) ? outcomeRaw : 'RETRYING') as
        | 'DELIVERED'
        | 'FAILED'
        | 'RETRYING';
      const db = getErpStoreSync();
      const result = transitionOutboxEvent({
        db,
        actor,
        orgId,
        eventId: String(req.params.eventId || ''),
        outcome,
        targetDocRef: req.body?.targetDocRef ? String(req.body.targetDocRef) : undefined,
        errorMessage: req.body?.errorMessage ? String(req.body.errorMessage) : undefined,
        expectedVersion:
          typeof req.body?.expectedVersion === 'number' ? req.body.expectedVersion : undefined,
      });
      saveErpStore(result.db);
      res.json({ ok: true, event: result.event });
    } catch (err) {
      handleFoundationError(res, err);
    }
  });

  // Organisation-specific numbering sequences
  router.get('/foundations/sequences', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requireAdminOrRoot(actor, res)) return;
    const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
    const db = getErpStoreSync();
    const sequences = (db.tenantNumberSequences ?? []).filter((s) => s.organisation_id === orgId);
    res.json({ ok: true, organisationId: orgId, sequences });
  });

  router.post('/foundations/sequences/allocate', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!isSuperSuperAdmin(actor) && !actor.isSuperAdmin && !checkUserPrivilege(actor, 'admin', 'edit')) {
      res.status(403).json({ ok: false, error: 'Admin Edit privilege required to allocate document sequences.' });
      return;
    }
    try {
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const docType = String(req.body?.docType || '').trim();
      const prefix = String(req.body?.prefix || docType).trim();
      if (!docType || !prefix) {
        res.status(400).json({ ok: false, error: 'docType and prefix are required.' });
        return;
      }
      const db = getErpStoreSync();
      const out = allocateTenantDocNumber(
        db,
        orgId,
        docType,
        prefix,
        Number(req.body?.fiscalYear) || new Date().getFullYear(),
        Math.max(3, Math.min(10, Number(req.body?.padLength) || 5))
      );
      saveErpStore(out.db);
      res.json({ ok: true, docNumber: out.docNumber, sequence: out.sequence });
    } catch (err) {
      handleFoundationError(res, err);
    }
  });

  // Centralized Maker-Checker Approval History
  router.get('/foundations/approvals', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requireAdminOrRoot(actor, res) && !checkUserPrivilege(actor, 'qm', 'view') && !checkUserPrivilege(actor, 'fi', 'view')) {
      res.status(403).json({ ok: false, error: 'Approval history requires Admin, QM, or FI View privilege.' });
      return;
    }
    const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
    const recordRef = String(req.query.recordRef || '').trim();
    const db = getErpStoreSync();
    let approvals = (db.foundationApprovals ?? []).filter((a) => a.organisation_id === orgId);
    if (recordRef) approvals = approvals.filter((a) => a.recordRef === recordRef);
    res.json({ ok: true, organisationId: orgId, approvals: approvals.slice(0, 200) });
  });

  router.post('/foundations/approvals/decide', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    try {
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const allowedStages = new Set(['MAKER_SUBMIT', 'CHECKER_REVIEW', 'TECH_REVIEW', 'FINAL_APPROVAL', 'REJECTED', 'RETURNED']);
      const allowedDecisions = new Set(['SUBMITTED', 'APPROVED', 'REJECTED', 'RETURNED']);
      const stage = String(req.body?.stage || 'FINAL_APPROVAL').toUpperCase();
      const decision = String(req.body?.decision || 'APPROVED').toUpperCase();
      const recordId = String(req.body?.recordId || '').trim();
      const recordRef = String(req.body?.recordRef || '').trim();
      const makerUserId = String(req.body?.makerUserId || '').trim();
      const moduleKeyRaw = String(req.body?.moduleKey || '').trim().toLowerCase();
      if (!allowedStages.has(stage) || !allowedDecisions.has(decision)) {
        res.status(400).json({ ok: false, error: 'Invalid approval stage or decision value.' });
        return;
      }
      if (!recordId || !recordRef || !moduleKeyRaw || (decision === 'APPROVED' && !makerUserId)) {
        res.status(400).json({ ok: false, error: 'moduleKey, recordId, recordRef, and makerUserId (for approvals) are required.' });
        return;
      }
      if (!Object.prototype.hasOwnProperty.call(actor.privileges, moduleKeyRaw)) {
        res.status(400).json({ ok: false, error: `Unknown module key: ${moduleKeyRaw}` });
        return;
      }
      const db = getErpStoreSync();
      const out = recordCentralApprovalDecision({
        db,
        actor,
        orgId,
        workflowId: String(req.body?.workflowId || 'WF_GENERAL').slice(0, 60),
        moduleKey: moduleKeyRaw as keyof ErpUser['privileges'],
        recordId,
        recordRef,
        stage: stage as 'MAKER_SUBMIT' | 'CHECKER_REVIEW' | 'TECH_REVIEW' | 'FINAL_APPROVAL' | 'REJECTED' | 'RETURNED',
        decision: decision as 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'RETURNED',
        makerUserId: makerUserId || actor.id,
        reason: String(req.body?.reason || ''),
        amountInr: typeof req.body?.amountInr === 'number' ? req.body.amountInr : undefined,
        signatureId: req.body?.signatureId ? String(req.body.signatureId).slice(0, 80) : undefined,
        requirePasswordReauth: Boolean(req.body?.requirePasswordReauth),
        confirmPassword: req.body?.confirmPassword ? String(req.body.confirmPassword) : undefined,
      });
      saveErpStore(out.db);
      res.status(201).json({ ok: true, approval: out.approval });
    } catch (err) {
      handleFoundationError(res, err);
    }
  });

  // Org-scoped configuration engine (versioned + mandatory reason)
  router.get('/foundations/configs', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requireAdminOrRoot(actor, res)) return;
    const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
    const db = getErpStoreSync();
    const configs = (db.foundationConfigs ?? []).filter((c) => c.organisation_id === orgId);
    res.json({ ok: true, organisationId: orgId, configs });
  });

  router.put('/foundations/configs', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    try {
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const allowedCats = new Set([
        'FEATURE_FLAG',
        'APPROVAL_MATRIX',
        'VALIDATION_RULE',
        'NUMBERING_POLICY',
        'LAYOUT_OVERRIDE',
        'INTEGRATION_POLICY',
      ]);
      const rawCat = String(req.body?.category || 'FEATURE_FLAG').toUpperCase();
      if (!allowedCats.has(rawCat)) {
        res.status(400).json({ ok: false, error: `Unsupported configuration category: ${rawCat}` });
        return;
      }
      const db = getErpStoreSync();
      const out = upsertFoundationConfig({
        db,
        actor,
        orgId,
        configKey: String(req.body?.configKey || ''),
        category: rawCat as FoundationConfigRecord['category'],
        configValueJson:
          req.body?.configValueJson && typeof req.body.configValueJson === 'object'
            ? (req.body.configValueJson as Record<string, unknown>)
            : {},
        enabled: req.body?.enabled !== false,
        reasonForChange: String(req.body?.reasonForChange || ''),
        expectedVersion:
          typeof req.body?.expectedVersion === 'number' ? req.body.expectedVersion : undefined,
        confirmPassword: req.body?.confirmPassword ? String(req.body.confirmPassword) : undefined,
      });
      saveErpStore(out.db);
      res.json({ ok: true, record: out.record });
    } catch (err) {
      handleFoundationError(res, err);
    }
  });
}
