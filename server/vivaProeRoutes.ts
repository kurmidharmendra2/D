import crypto from 'node:crypto';
import type { NextFunction, Request, Response, Router } from 'express';
import type { ErpUser } from '../src/types/erp.ts';
import type {
  VivaAccessionStatus,
  VivaAnalyzer,
  VivaAnalyzerWorkflowStage,
  VivaAssayCategory,
  VivaAssayMaster,
  VivaCalibration,
  VivaLabReport,
  VivaMaintenanceLog,
  VivaMessageProtocol,
  VivaPriority,
  VivaProcessingQueueItem,
  VivaQcRun,
  VivaReagentLot,
  VivaSampleRegistration,
  VivaTestRequest,
  VivaTestResult,
  VivaTestingPurpose,
  VivaValidationStatus,
} from '../src/types/vivaProe.ts';
import {
  VIVA_MODEL_REFERENCE_SPEC,
  VIVA_REFERENCE_ASSAY_TEMPLATES,
} from '../src/config/vivaProeReference.config.ts';
import {
  appendServerAudit,
  checkUserPrivilege,
  getErpStoreSync,
  isSuperSuperAdmin,
  saveErpStore,
  verifySecret,
} from './erpStore.ts';
import { createFormalSignatureProof } from './esignService.ts';
import {
  VivaGuardError,
  appendVivaAudit,
  buildVivaDashboard,
  ensureVivaState,
  evaluateAssayReleaseGates,
  evaluateWestgardRules,
  getOrCreateVivaConfig,
  isReagentLotUsable,
  parseAndValidateInstrumentMessage,
  verifyVivaAuditIntegrity,
} from './vivaProeEngine.ts';
import { mirrorVivaRowToPostgres } from './vivaProePgSync.ts';

interface AuthedRequest extends Request {
  authUser?: ErpUser;
}

export interface VivaRouteDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  resolveEffectiveOrg: (actor: ErpUser, requestedOrgId?: string) => string;
}

function handleVivaError(res: Response, err: unknown) {
  if (err instanceof VivaGuardError) {
    res.status(err.statusCode).json({ ok: false, success: false, code: err.code, error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected laboratory service error.';
  res.status(500).json({ ok: false, success: false, code: 'VIVA_ERROR', error: msg });
}

function str(val: unknown, maxLen = 400): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function numOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function requirePriv(
  actor: ErpUser,
  action: 'view' | 'add' | 'edit' | 'delete' | 'approve' | 'print',
  res: Response
): boolean {
  if (isSuperSuperAdmin(actor) || actor.isSuperAdmin) return true;
  if (checkUserPrivilege(actor, 'viva_proe', action === 'print' ? 'view' : action)) return true;
  // Also allow users with equivalent LIMS/QM role if viva_proe was not yet toggled on legacy user record
  if (checkUserPrivilege(actor, 'qm', action === 'print' ? 'view' : action)) return true;
  res.status(403).json({
    ok: false,
    success: false,
    code: 'FORBIDDEN',
    error: `Access denied: VIVA-ProE '${action}' privilege required.`,
  });
  return false;
}

function verifyReauthPassword(actor: ErpUser, passwordRaw: unknown, required: boolean): boolean {
  if (!required) return false;
  if (actor.isGuest) {
    throw new VivaGuardError(403, 'GUEST_READ_ONLY', 'Guest sandbox users cannot execute electronically signed approvals.');
  }
  const pwd = typeof passwordRaw === 'string' ? passwordRaw : '';
  if (!pwd) {
    throw new VivaGuardError(400, 'PASSWORD_REAUTH_REQUIRED', 'Password re-authentication is required for this controlled approval.');
  }
  if (!actor.passwordHash) {
    throw new VivaGuardError(400, 'PASSWORD_HASH_MISSING', 'Account password credential unavailable for re-authentication.');
  }
  if (!verifySecret(pwd, actor.passwordHash)) {
    throw new VivaGuardError(401, 'INVALID_REAUTH_PASSWORD', 'Password re-authentication failed. Approval blocked.');
  }
  return true;
}

function generateSeqId(prefix: string): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

export function mountVivaProeRoutes(router: Router, deps: VivaRouteDeps): void {
  const { requireAuth, resolveEffectiveOrg } = deps;

  // Bootstrap all tenant-scoped VIVA-ProE records + linked ERP context
  router.get('/viva/bootstrap', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'view', res)) return;
    const orgId = resolveEffectiveOrg(actor, str(req.query.orgId));
    const db = getErpStoreSync();
    const viva = ensureVivaState(db);
    const config = getOrCreateVivaConfig(viva, orgId);

    const byOrg = <T extends { organisation_id: string }>(arr: T[]) =>
      arr.filter((item) => item.organisation_id === orgId);

    const auditEvents = byOrg(viva.auditEvents);

    res.json({
      ok: true,
      success: true,
      organisationId: orgId,
      modelReference: VIVA_MODEL_REFERENCE_SPEC,
      config,
      dashboard: buildVivaDashboard(viva, orgId),
      analyzers: byOrg(viva.analyzers),
      assays: byOrg(viva.assays),
      samples: byOrg(viva.samples),
      trackingEvents: byOrg(viva.trackingEvents),
      testRequests: byOrg(viva.testRequests),
      reagentLots: byOrg(viva.reagentLots),
      reagentConsumptions: byOrg(viva.reagentConsumptions),
      calibrations: byOrg(viva.calibrations),
      qcRuns: byOrg(viva.qcRuns),
      processingQueue: byOrg(viva.processingQueue),
      instrumentMessages: byOrg(viva.instrumentMessages),
      testResults: byOrg(viva.testResults),
      resultReviews: byOrg(viva.resultReviews),
      reports: byOrg(viva.reports),
      maintenanceLogs: byOrg(viva.maintenanceLogs),
      auditEvents: [...auditEvents].reverse().slice(0, 300),
      auditIntegrity: verifyVivaAuditIntegrity(auditEvents),
      erpLinks: {
        purchaseOrders: (db.purchaseOrders || [])
          .filter((p) => p.organisation_id === orgId)
          .slice(0, 50)
          .map((p) => ({ id: p.id, poNumber: p.poNumber, vendorName: p.vendorName, status: p.status })),
        grns: (db.grns || [])
          .filter((g) => g.organisation_id === orgId)
          .slice(0, 50)
          .map((g) => ({ id: g.id, grnNumber: g.grnNumber, materialName: g.materialName, batchNumber: g.batchNumber })),
        sops: (db.sops || [])
          .filter((s) => s.organisation_id === orgId)
          .slice(0, 50)
          .map((s) => ({ id: s.id, sopNumber: s.sopNumber, title: s.title, status: s.status })),
        deviations: (db.deviations || [])
          .filter((d) => d.organisation_id === orgId)
          .slice(0, 50)
          .map((d) => ({ id: d.id, deviationNo: d.devNumber, title: d.description.slice(0, 80), status: d.status })),
        capas: (db.capas || [])
          .filter((c) => c.organisation_id === orgId)
          .slice(0, 50)
          .map((c) => ({ id: c.id, capaNo: c.capaNumber, status: c.status })),
        equipment: (db.equipment || [])
          .filter((e) => e.organisation_id === orgId)
          .slice(0, 50)
          .map((e) => ({ id: e.id, assetCode: e.equipmentCode, name: e.name, status: e.operationalStatus })),
      },
    });
  });

  // Filtered Executive Dashboard (real PostgreSQL / stored records only)
  router.get('/viva/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'view', res)) return;
    const orgId = resolveEffectiveOrg(actor, str(req.query.orgId));
    const db = getErpStoreSync();
    const viva = ensureVivaState(db);
    const dashboard = buildVivaDashboard(viva, orgId, {
      laboratory: str(req.query.laboratory) || undefined,
      department: str(req.query.department) || undefined,
      dateFrom: str(req.query.dateFrom) || undefined,
      dateTo: str(req.query.dateTo) || undefined,
      analyzerPk: str(req.query.analyzerPk) || undefined,
      category: (str(req.query.category) as VivaAssayCategory | '') || undefined,
      status: str(req.query.status) || undefined,
    });
    res.json({ ok: true, success: true, organisationId: orgId, dashboard });
  });

  // Seed unvalidated reference assay templates (explicit opt-in ONLY, blank cut-offs & ranges)
  router.post('/viva/assays/seed-reference-templates', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const existingCodes = new Set(
        viva.assays.filter((a) => a.organisation_id === orgId).map((a) => a.assayCode.toUpperCase())
      );
      const now = new Date().toISOString();
      const created: VivaAssayMaster[] = [];
      for (const tpl of VIVA_REFERENCE_ASSAY_TEMPLATES) {
        if (existingCodes.has(tpl.assayCode.toUpperCase())) continue;
        const assay: VivaAssayMaster = {
          id: `vass-${crypto.randomUUID()}`,
          organisation_id: orgId,
          assayCode: tpl.assayCode,
          assayName: tpl.assayName,
          category: tpl.category,
          testingPurpose: tpl.testingPurpose,
          availabilityStatus: 'DRAFT',
          manufacturer: '',
          approvedReagentCode: '',
          compatibleModels: [],
          specimenType: tpl.defaultSpecimenTypeHint,
          methodology: '',
          units: '',
          cutoffValue: null,
          cutoffOperator: '',
          referenceLow: null,
          referenceHigh: null,
          decisionLimitNote: 'Reference name template only — configure validated parameters before activation.',
          calibrationIntervalHrs: null,
          qcRequired: true,
          qcLevelsRequired: null,
          qcMean: null,
          qcSd: null,
          westgardRules: ['1_2s', '1_3s', '2_2s', 'R_4s'],
          validationStatus: 'NOT_VALIDATED',
          effectiveDate: '',
          revision: 1,
          revisionHistory: [
            {
              revision: 1,
              changedBy: actor.name,
              changedAt: now,
              reason: 'Loaded unvalidated reference assay name template (no cut-offs or manufacturer specs assumed).',
              validationStatus: 'NOT_VALIDATED',
              cutoffValue: null,
            },
          ],
          edmsSopRef: '',
          isReferenceTemplate: true,
          createdBy: actor.name,
          createdAt: now,
          updatedAt: now,
        };
        viva.assays.push(assay);
        created.push(assay);
        void mirrorVivaRowToPostgres('viva_assay_master', {
          id: assay.id,
          organisation_id: orgId,
          assay_code: assay.assayCode,
          assay_name: assay.assayName,
          category: assay.category,
          testing_purpose: assay.testingPurpose,
          availability_status: assay.availabilityStatus,
          specimen_type: assay.specimenType,
          decision_limit_note: assay.decisionLimitNote,
          qc_required: assay.qcRequired,
          westgard_rules: assay.westgardRules,
          validation_status: assay.validationStatus,
          revision: assay.revision,
          revision_history: assay.revisionHistory,
          is_reference_template: true,
          created_by: actor.name,
        }, 'id');
      }
      if (created.length > 0) {
        appendVivaAudit(viva, {
          orgId,
          entityType: 'ASSAY_MASTER',
          entityId: 'TEMPLATE_BATCH',
          action: 'LOAD_REFERENCE_TEMPLATES',
          actor,
          reason: `Loaded ${created.length} unvalidated reference assay templates (authorization & validation pending).`,
        });
        saveErpStore(db);
      }
      res.status(201).json({ ok: true, success: true, createdCount: created.length, assays: created });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Create or update Assay Master record
  router.post('/viva/assays', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const assayCode = str(req.body?.assayCode, 40).toUpperCase();
      const assayName = str(req.body?.assayName, 160);
      const category = str(req.body?.category, 40) as VivaAssayCategory;
      if (!assayCode || !assayName || !category) {
        throw new VivaGuardError(400, 'MISSING_FIELDS', 'assayCode, assayName, and category are required.');
      }
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const duplicate = viva.assays.find(
        (a) => a.organisation_id === orgId && a.assayCode.toUpperCase() === assayCode
      );
      if (duplicate) {
        throw new VivaGuardError(409, 'DUPLICATE_ASSAY', `Assay code ${assayCode} already exists. Edit the existing record to create a new revision.`);
      }
      const now = new Date().toISOString();
      const validationStatus = (str(req.body?.validationStatus, 30) || 'NOT_VALIDATED') as VivaValidationStatus;
      const assay: VivaAssayMaster = {
        id: `vass-${crypto.randomUUID()}`,
        organisation_id: orgId,
        assayCode,
        assayName,
        category,
        testingPurpose: (str(req.body?.testingPurpose, 30) || 'SCREENING') as VivaTestingPurpose,
        availabilityStatus: (str(req.body?.availabilityStatus, 30) || 'DRAFT') as VivaAssayMaster['availabilityStatus'],
        manufacturer: str(req.body?.manufacturer, 120),
        approvedReagentCode: str(req.body?.approvedReagentCode, 80),
        compatibleModels: Array.isArray(req.body?.compatibleModels)
          ? req.body.compatibleModels.map((m: unknown) => str(m, 80)).filter(Boolean)
          : str(req.body?.compatibleModels).split(',').map((s) => s.trim()).filter(Boolean),
        specimenType: str(req.body?.specimenType, 80),
        methodology: str(req.body?.methodology, 120),
        units: str(req.body?.units, 40),
        cutoffValue: numOrNull(req.body?.cutoffValue),
        cutoffOperator: (['>=', '>', '<=', '<', ''].includes(str(req.body?.cutoffOperator, 4))
          ? str(req.body?.cutoffOperator, 4)
          : '') as VivaAssayMaster['cutoffOperator'],
        referenceLow: numOrNull(req.body?.referenceLow),
        referenceHigh: numOrNull(req.body?.referenceHigh),
        decisionLimitNote: str(req.body?.decisionLimitNote, 300),
        calibrationIntervalHrs: numOrNull(req.body?.calibrationIntervalHrs),
        qcRequired: req.body?.qcRequired !== false,
        qcLevelsRequired: numOrNull(req.body?.qcLevelsRequired),
        qcMean: numOrNull(req.body?.qcMean),
        qcSd: numOrNull(req.body?.qcSd),
        westgardRules: Array.isArray(req.body?.westgardRules)
          ? req.body.westgardRules.map((r: unknown) => str(r, 12)).filter(Boolean)
          : ['1_2s', '1_3s', '2_2s', 'R_4s'],
        validationStatus,
        effectiveDate: str(req.body?.effectiveDate, 20),
        revision: 1,
        revisionHistory: [
          {
            revision: 1,
            changedBy: actor.name,
            changedAt: now,
            reason: str(req.body?.reason, 200) || 'Initial assay master creation.',
            validationStatus,
            cutoffValue: numOrNull(req.body?.cutoffValue),
          },
        ],
        edmsSopRef: str(req.body?.edmsSopRef, 80),
        isReferenceTemplate: false,
        createdBy: actor.name,
        createdAt: now,
        updatedAt: now,
      };
      viva.assays.push(assay);
      appendVivaAudit(viva, {
        orgId,
        entityType: 'ASSAY_MASTER',
        entityId: assay.id,
        action: 'CREATE',
        actor,
        afterSnapshot: { assayCode: assay.assayCode, validationStatus: assay.validationStatus, revision: 1 },
      });
      saveErpStore(db);
      void mirrorVivaRowToPostgres('viva_assay_master', {
        id: assay.id,
        organisation_id: orgId,
        assay_code: assay.assayCode,
        assay_name: assay.assayName,
        category: assay.category,
        testing_purpose: assay.testingPurpose,
        availability_status: assay.availabilityStatus,
        manufacturer: assay.manufacturer,
        approved_reagent_code: assay.approvedReagentCode,
        compatible_models: assay.compatibleModels,
        specimen_type: assay.specimenType,
        methodology: assay.methodology,
        units: assay.units,
        cutoff_value: assay.cutoffValue,
        cutoff_operator: assay.cutoffOperator,
        reference_low: assay.referenceLow,
        reference_high: assay.referenceHigh,
        decision_limit_note: assay.decisionLimitNote,
        calibration_interval_hrs: assay.calibrationIntervalHrs,
        qc_required: assay.qcRequired,
        qc_levels_required: assay.qcLevelsRequired,
        qc_mean: assay.qcMean,
        qc_sd: assay.qcSd,
        westgard_rules: assay.westgardRules,
        validation_status: assay.validationStatus,
        effective_date: assay.effectiveDate,
        revision: assay.revision,
        revision_history: assay.revisionHistory,
        edms_sop_ref: assay.edmsSopRef,
        is_reference_template: false,
        created_by: actor.name,
      }, 'id');
      res.status(201).json({ ok: true, success: true, assay });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  router.patch('/viva/assays/:id', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'edit', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const assay = viva.assays.find((a) => a.organisation_id === orgId && a.id === req.params.id);
      if (!assay) throw new VivaGuardError(404, 'ASSAY_NOT_FOUND', 'Assay record not found.');
      const before = { revision: assay.revision, validationStatus: assay.validationStatus, cutoffValue: assay.cutoffValue };
      const now = new Date().toISOString();
      const reason = str(req.body?.reason, 240) || 'Updated assay configuration.';

      if (req.body?.manufacturer !== undefined) assay.manufacturer = str(req.body.manufacturer, 120);
      if (req.body?.approvedReagentCode !== undefined) assay.approvedReagentCode = str(req.body.approvedReagentCode, 80);
      if (req.body?.specimenType !== undefined) assay.specimenType = str(req.body.specimenType, 80);
      if (req.body?.methodology !== undefined) assay.methodology = str(req.body.methodology, 120);
      if (req.body?.units !== undefined) assay.units = str(req.body.units, 40);
      if (req.body?.cutoffValue !== undefined) assay.cutoffValue = numOrNull(req.body.cutoffValue);
      if (req.body?.cutoffOperator !== undefined) assay.cutoffOperator = str(req.body.cutoffOperator, 4) as VivaAssayMaster['cutoffOperator'];
      if (req.body?.referenceLow !== undefined) assay.referenceLow = numOrNull(req.body.referenceLow);
      if (req.body?.referenceHigh !== undefined) assay.referenceHigh = numOrNull(req.body.referenceHigh);
      if (req.body?.decisionLimitNote !== undefined) assay.decisionLimitNote = str(req.body.decisionLimitNote, 300);
      if (req.body?.calibrationIntervalHrs !== undefined) assay.calibrationIntervalHrs = numOrNull(req.body.calibrationIntervalHrs);
      if (req.body?.qcRequired !== undefined) assay.qcRequired = Boolean(req.body.qcRequired);
      if (req.body?.qcLevelsRequired !== undefined) assay.qcLevelsRequired = numOrNull(req.body.qcLevelsRequired);
      if (req.body?.qcMean !== undefined) assay.qcMean = numOrNull(req.body.qcMean);
      if (req.body?.qcSd !== undefined) assay.qcSd = numOrNull(req.body.qcSd);
      if (req.body?.effectiveDate !== undefined) assay.effectiveDate = str(req.body.effectiveDate, 20);
      if (req.body?.edmsSopRef !== undefined) assay.edmsSopRef = str(req.body.edmsSopRef, 80);
      if (req.body?.availabilityStatus) assay.availabilityStatus = str(req.body.availabilityStatus, 30) as VivaAssayMaster['availabilityStatus'];
      if (req.body?.validationStatus) assay.validationStatus = str(req.body.validationStatus, 30) as VivaValidationStatus;
      if (Array.isArray(req.body?.westgardRules)) {
        assay.westgardRules = req.body.westgardRules.map((r: unknown) => str(r, 12)).filter(Boolean);
      }

      if (assay.availabilityStatus === 'ACTIVE' && assay.validationStatus !== 'VALIDATED') {
        throw new VivaGuardError(400, 'ASSAY_NOT_VALIDATED', 'Assay must have validationStatus=VALIDATED before setting availabilityStatus=ACTIVE.');
      }

      assay.revision += 1;
      assay.updatedAt = now;
      assay.revisionHistory.push({
        revision: assay.revision,
        changedBy: actor.name,
        changedAt: now,
        reason,
        validationStatus: assay.validationStatus,
        cutoffValue: assay.cutoffValue,
      });

      appendVivaAudit(viva, {
        orgId,
        entityType: 'ASSAY_MASTER',
        entityId: assay.id,
        action: 'UPDATE',
        actor,
        reason,
        beforeSnapshot: before,
        afterSnapshot: { revision: assay.revision, validationStatus: assay.validationStatus, cutoffValue: assay.cutoffValue },
      });
      saveErpStore(db);
      res.json({ ok: true, success: true, assay });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Sample Registration
  router.post('/viva/samples', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const subjectId = str(req.body?.subjectId, 80);
      const subjectName = str(req.body?.subjectName, 160);
      const specimenType = str(req.body?.specimenType, 80);
      if (!subjectId || !subjectName || !specimenType) {
        throw new VivaGuardError(400, 'MISSING_FIELDS', 'subjectId, subjectName (or pseudonym), and specimenType are required.');
      }
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const sampleId = str(req.body?.sampleId, 60) || generateSeqId('VSMP');
      const barcode = str(req.body?.barcode, 80) || `VP-${sampleId}`;
      if (viva.samples.some((s) => s.organisation_id === orgId && (s.sampleId === sampleId || s.barcode === barcode))) {
        throw new VivaGuardError(409, 'DUPLICATE_SAMPLE', `Sample ID ${sampleId} or barcode ${barcode} already exists.`);
      }
      const now = new Date().toISOString();
      const sample: VivaSampleRegistration = {
        id: `vsmp-${crypto.randomUUID()}`,
        organisation_id: orgId,
        sampleId,
        barcode,
        subjectId,
        subjectName,
        isPseudonymous: Boolean(req.body?.isPseudonymous),
        dateOfBirth: str(req.body?.dateOfBirth, 20),
        gender: str(req.body?.gender, 24),
        orderingOrganisation: str(req.body?.orderingOrganisation, 160) || orgId,
        requestingDepartment: str(req.body?.requestingDepartment, 100),
        requestingPhysician: str(req.body?.requestingPhysician, 120),
        laboratory: str(req.body?.laboratory, 120) || getOrCreateVivaConfig(viva, orgId).defaultLaboratoryName,
        collectionAt: str(req.body?.collectionAt, 40) || now,
        receivedAt: str(req.body?.receivedAt, 40) || now,
        specimenType,
        collectionLocation: str(req.body?.collectionLocation, 120),
        containerType: str(req.body?.containerType, 80),
        priority: (str(req.body?.priority, 16).toUpperCase() === 'STAT' ? 'STAT' : 'ROUTINE') as VivaPriority,
        sampleCondition: str(req.body?.sampleCondition, 120) || 'Intact / Sealed',
        chainOfCustodyStatus: str(req.body?.chainOfCustodyStatus, 60) || 'INITIATED',
        consentReference: str(req.body?.consentReference, 100),
        specialInstructions: str(req.body?.specialInstructions, 400),
        accessionStatus: 'REGISTERED',
        rejectionReason: '',
        storageLocation: str(req.body?.storageLocation, 120),
        retentionUntil: str(req.body?.retentionUntil, 20),
        disposalStatus: 'RETAINED',
        disposalApprovedBy: '',
        disposalApprovedAt: '',
        parentSampleId: str(req.body?.parentSampleId, 60),
        linkedLimsLotRef: str(req.body?.linkedLimsLotRef, 80),
        createdBy: actor.name,
        createdAt: now,
        updatedAt: now,
      };
      viva.samples.push(sample);
      viva.trackingEvents.push({
        id: `vtrk-${crypto.randomUUID()}`,
        organisation_id: orgId,
        samplePk: sample.id,
        sampleId: sample.sampleId,
        eventType: 'REGISTERED',
        fromLocation: sample.collectionLocation,
        toLocation: sample.laboratory,
        aliquotCode: '',
        conditionNote: sample.sampleCondition,
        custodyActorId: actor.id,
        custodyActorName: actor.name,
        signatureRef: '',
        eventAt: now,
      });

      // Optionally create linked test requests immediately
      const requestedAssayIds: string[] = Array.isArray(req.body?.assayIds)
        ? req.body.assayIds.map((x: unknown) => str(x, 80)).filter(Boolean)
        : [];
      for (const aId of requestedAssayIds) {
        const assay = viva.assays.find((a) => a.organisation_id === orgId && a.id === aId);
        if (!assay) continue;
        viva.testRequests.push({
          id: `vreq-${crypto.randomUUID()}`,
          organisation_id: orgId,
          requestNumber: generateSeqId('VREQ'),
          samplePk: sample.id,
          sampleId: sample.sampleId,
          assayPk: assay.id,
          assayCode: assay.assayCode,
          assayName: assay.assayName,
          category: assay.category,
          priority: sample.priority,
          status: 'PENDING',
          requestedBy: actor.name,
          requestedAt: now,
          notes: sample.specialInstructions,
        });
      }

      appendVivaAudit(viva, {
        orgId,
        entityType: 'SAMPLE',
        entityId: sample.id,
        action: 'REGISTER',
        actor,
        afterSnapshot: { sampleId: sample.sampleId, barcode: sample.barcode, specimenType: sample.specimenType },
      });
      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'VIVA_PROE',
        action: 'CREATE',
        recordRef: `${sample.sampleId} (${sample.barcode})`,
        oldValue: '-',
        newValue: `Registered specimen (${sample.specimenType})`,
        createdByUserId: actor.id,
        createdByName: actor.name,
      });
      saveErpStore(db);
      void mirrorVivaRowToPostgres('viva_sample_registration', {
        id: sample.id,
        organisation_id: orgId,
        sample_id: sample.sampleId,
        barcode: sample.barcode,
        subject_id: sample.subjectId,
        subject_name: sample.subjectName,
        is_pseudonymous: sample.isPseudonymous,
        specimen_type: sample.specimenType,
        priority: sample.priority,
        accession_status: sample.accessionStatus,
        created_by: actor.name,
      }, 'id');
      res.status(201).json({ ok: true, success: true, sample });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Specimen Accessioning / Chain-of-Custody Actions
  router.post('/viva/samples/:id/accession', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const action = str(req.body?.action, 40).toUpperCase();
    const isApprovalAction = action === 'DISPOSAL_APPROVED';
    if (!requirePriv(actor, isApprovalAction ? 'approve' : 'edit', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const config = getOrCreateVivaConfig(viva, orgId);
      const sample = viva.samples.find((s) => s.organisation_id === orgId && s.id === req.params.id);
      if (!sample) throw new VivaGuardError(404, 'SAMPLE_NOT_FOUND', 'Sample record not found.');
      const now = new Date().toISOString();
      const note = str(req.body?.note, 300);
      let sigRef = '';

      if (action === 'ACCEPT') {
        sample.accessionStatus = 'ACCEPTED';
        sample.chainOfCustodyStatus = 'ACCEPTED_IN_LAB';
        sample.receivedAt = sample.receivedAt || now;
      } else if (action === 'REJECT') {
        if (!note) throw new VivaGuardError(400, 'REASON_REQUIRED', 'Rejection reason is required.');
        sample.accessionStatus = 'REJECTED';
        sample.rejectionReason = note;
        sample.chainOfCustodyStatus = 'REJECTED';
      } else if (action === 'RECOLLECT') {
        sample.accessionStatus = 'RECOLLECTION_REQUESTED';
        sample.rejectionReason = note;
      } else if (action === 'TRANSFER') {
        sample.accessionStatus = 'TRANSFERRED' as VivaAccessionStatus;
        sample.storageLocation = str(req.body?.toLocation, 120) || sample.storageLocation;
      } else if (action === 'STORAGE_UPDATE') {
        sample.storageLocation = str(req.body?.toLocation, 120) || sample.storageLocation;
        if (req.body?.retentionUntil) sample.retentionUntil = str(req.body.retentionUntil, 20);
      } else if (action === 'ALIQUOT') {
        const aliquotCode = str(req.body?.aliquotCode, 60) || `${sample.sampleId}-A${viva.trackingEvents.filter((e) => e.samplePk === sample.id && e.eventType === 'ALIQUOT_CREATED').length + 1}`;
        viva.trackingEvents.push({
          id: `vtrk-${crypto.randomUUID()}`,
          organisation_id: orgId,
          samplePk: sample.id,
          sampleId: sample.sampleId,
          eventType: 'ALIQUOT_CREATED',
          fromLocation: sample.storageLocation,
          toLocation: str(req.body?.toLocation, 120) || sample.storageLocation,
          aliquotCode,
          conditionNote: note || 'Aliquot created from parent specimen.',
          custodyActorId: actor.id,
          custodyActorName: actor.name,
          signatureRef: '',
          eventAt: now,
        });
        sample.updatedAt = now;
        appendVivaAudit(viva, { orgId, entityType: 'SAMPLE', entityId: sample.id, action: 'ALIQUOT_CREATED', actor, reason: `Aliquot ${aliquotCode}` });
        saveErpStore(db);
        res.json({ ok: true, success: true, sample, aliquotCode });
        return;
      } else if (action === 'DISPOSAL_REQUEST') {
        sample.disposalStatus = 'DISPOSAL_REQUESTED';
      } else if (action === 'DISPOSAL_APPROVED') {
        verifyReauthPassword(actor, req.body?.reauthPassword, config.requirePasswordOnApproval);
        const proof = createFormalSignatureProof({
          organisationId: orgId,
          userId: actor.id,
          userName: actor.name,
          userRole: actor.roleTitle || actor.roleTemplate,
          recordId: sample.id,
          recordRef: sample.sampleId,
          moduleKey: 'viva_proe',
          documentVersion: '1',
          meaning: 'APPROVED',
          documentSnapshot: { sampleId: sample.sampleId, action: 'DISPOSAL_APPROVED', note },
          reasonForChange: note || 'Authorized specimen disposal after retention period.',
        });
        sigRef = proof.signatureId;
        sample.disposalStatus = 'DISPOSED';
        sample.disposalApprovedBy = actor.name;
        sample.disposalApprovedAt = now;
      } else {
        throw new VivaGuardError(400, 'INVALID_ACTION', `Unsupported accession action: ${action}`);
      }

      sample.updatedAt = now;
      const mappedEvent = (
        action === 'ACCEPT' ? 'ACCEPTED'
          : action === 'REJECT' ? 'REJECTED'
            : action === 'RECOLLECT' ? 'RECOLLECTION_REQUESTED'
              : action === 'TRANSFER' ? 'TRANSFERRED'
                : action === 'DISPOSAL_REQUEST' ? 'DISPOSAL_REQUESTED'
                  : action === 'DISPOSAL_APPROVED' ? 'DISPOSAL_APPROVED'
                    : 'STORAGE_UPDATED'
      );
      viva.trackingEvents.push({
        id: `vtrk-${crypto.randomUUID()}`,
        organisation_id: orgId,
        samplePk: sample.id,
        sampleId: sample.sampleId,
        eventType: mappedEvent,
        fromLocation: sample.laboratory,
        toLocation: str(req.body?.toLocation, 120) || sample.storageLocation,
        aliquotCode: '',
        conditionNote: note,
        custodyActorId: actor.id,
        custodyActorName: actor.name,
        signatureRef: sigRef,
        eventAt: now,
      });
      appendVivaAudit(viva, { orgId, entityType: 'SAMPLE', entityId: sample.id, action, actor, reason: note, signatureRef: sigRef });
      saveErpStore(db);
      res.json({ ok: true, success: true, sample });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Test Request Creation
  router.post('/viva/test-requests', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const sample = viva.samples.find((s) => s.organisation_id === orgId && s.id === str(req.body?.samplePk));
      const assay = viva.assays.find((a) => a.organisation_id === orgId && a.id === str(req.body?.assayPk));
      if (!sample) throw new VivaGuardError(404, 'SAMPLE_NOT_FOUND', 'Sample not found.');
      if (!assay) throw new VivaGuardError(404, 'ASSAY_NOT_FOUND', 'Assay not found.');
      const testRequest: VivaTestRequest = {
        id: `vreq-${crypto.randomUUID()}`,
        organisation_id: orgId,
        requestNumber: generateSeqId('VREQ'),
        samplePk: sample.id,
        sampleId: sample.sampleId,
        assayPk: assay.id,
        assayCode: assay.assayCode,
        assayName: assay.assayName,
        category: assay.category,
        priority: (str(req.body?.priority, 16).toUpperCase() === 'STAT' ? 'STAT' : sample.priority),
        status: 'PENDING',
        requestedBy: actor.name,
        requestedAt: new Date().toISOString(),
        notes: str(req.body?.notes, 300),
      };
      viva.testRequests.push(testRequest);
      appendVivaAudit(viva, { orgId, entityType: 'TEST_REQUEST', entityId: testRequest.id, action: 'CREATE', actor, afterSnapshot: { sampleId: sample.sampleId, assayCode: assay.assayCode } });
      saveErpStore(db);
      res.status(201).json({ ok: true, success: true, testRequest });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Reagent Lot Receipt (SAP MM linked)
  router.post('/viva/reagents', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const reagentCode = str(req.body?.reagentCode, 60).toUpperCase();
      const manufacturer = str(req.body?.manufacturer, 120);
      const productName = str(req.body?.productName, 160);
      const lotNumber = str(req.body?.lotNumber, 80);
      const expiryDate = str(req.body?.expiryDate, 20);
      const receivedQty = numOrNull(req.body?.receivedQty);
      if (!reagentCode || !manufacturer || !productName || !lotNumber || !expiryDate || receivedQty === null || receivedQty <= 0) {
        throw new VivaGuardError(400, 'MISSING_FIELDS', 'reagentCode, manufacturer, productName, lotNumber, expiryDate, and positive receivedQty are required.');
      }
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      if (viva.reagentLots.some((l) => l.organisation_id === orgId && l.reagentCode === reagentCode && l.lotNumber === lotNumber)) {
        throw new VivaGuardError(409, 'DUPLICATE_REAGENT_LOT', `Reagent lot ${reagentCode}/${lotNumber} already exists.`);
      }
      const now = new Date().toISOString();
      const lot: VivaReagentLot = {
        id: `vrgt-${crypto.randomUUID()}`,
        organisation_id: orgId,
        reagentCode,
        manufacturer,
        productName,
        lotNumber,
        batchNumber: str(req.body?.batchNumber, 80),
        expiryDate,
        receivedQty,
        availableQty: receivedQty,
        unit: str(req.body?.unit, 20) || 'mL',
        storageCondition: str(req.body?.storageCondition, 120),
        tempRequirement: str(req.body?.tempRequirement, 60),
        onboardStatus: 'IN_STORAGE',
        openedDate: str(req.body?.openedDate, 20),
        inUseStabilityDays: numOrNull(req.body?.inUseStabilityDays),
        minStock: numOrNull(req.body?.minStock) ?? 0,
        reorderLevel: numOrNull(req.body?.reorderLevel) ?? 0,
        supplier: str(req.body?.supplier, 120),
        poReference: str(req.body?.poReference, 80),
        grnReference: str(req.body?.grnReference, 80),
        coaReference: str(req.body?.coaReference, 80),
        qaReleaseStatus: 'QUARANTINED', // Safe default: always enter quarantine until QA releases
        releasedBy: '',
        releasedAt: '',
        exceptionNote: '',
        createdBy: actor.name,
        createdAt: now,
        updatedAt: now,
      };
      viva.reagentLots.push(lot);
      viva.reagentConsumptions.push({
        id: `vrcon-${crypto.randomUUID()}`,
        organisation_id: orgId,
        reagentLotPk: lot.id,
        reagentCode: lot.reagentCode,
        lotNumber: lot.lotNumber,
        movementType: 'RECEIPT',
        quantity: receivedQty,
        unit: lot.unit,
        sampleId: '',
        assayCode: '',
        analyzerId: '',
        exceptionApprovedBy: '',
        reason: `Receipt (PO: ${lot.poReference || 'N/A'}, GRN: ${lot.grnReference || 'N/A'})`,
        recordedBy: actor.name,
        recordedAt: now,
      });
      appendVivaAudit(viva, { orgId, entityType: 'REAGENT_LOT', entityId: lot.id, action: 'RECEIPT_QUARANTINED', actor, afterSnapshot: { reagentCode, lotNumber, receivedQty, expiryDate } });
      saveErpStore(db);
      res.status(201).json({ ok: true, success: true, reagentLot: lot });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Reagent QA Release / Quarantine / Issue / Consume (blocks expired/unreleased!)
  router.post('/viva/reagents/:id/status', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const action = str(req.body?.action, 30).toUpperCase();
    const needsApprove = action === 'RELEASE' || action === 'REJECT' || Boolean(req.body?.exceptionApproved);
    if (!requirePriv(actor, needsApprove ? 'approve' : 'edit', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const lot = viva.reagentLots.find((l) => l.organisation_id === orgId && l.id === req.params.id);
      if (!lot) throw new VivaGuardError(404, 'REAGENT_NOT_FOUND', 'Reagent lot not found.');
      const now = new Date().toISOString();
      const today = now.slice(0, 10);
      const reason = str(req.body?.reason, 300);

      if (action === 'RELEASE') {
        if (lot.expiryDate < today) {
          throw new VivaGuardError(400, 'REAGENT_EXPIRED', `Cannot release expired lot ${lot.lotNumber} (expired ${lot.expiryDate}).`);
        }
        lot.qaReleaseStatus = 'RELEASED';
        lot.releasedBy = actor.name;
        lot.releasedAt = now;
      } else if (action === 'QUARANTINE') {
        lot.qaReleaseStatus = 'QUARANTINED';
      } else if (action === 'REJECT') {
        lot.qaReleaseStatus = 'REJECTED';
      } else if (action === 'LOAD_ONBOARD') {
        const usable = isReagentLotUsable(lot, today);
        if (!usable.ok) {
          throw new VivaGuardError(400, 'REAGENT_BLOCKED', usable.reason);
        }
        lot.onboardStatus = 'ONBOARD';
        if (!lot.openedDate) lot.openedDate = today;
      } else if (action === 'CONSUME' || action === 'ISSUE') {
        const qty = numOrNull(req.body?.quantity);
        if (qty === null || qty <= 0) throw new VivaGuardError(400, 'INVALID_QTY', 'Positive quantity required.');
        const usable = isReagentLotUsable(lot, today);
        const exceptionApproved = Boolean(req.body?.exceptionApproved) && Boolean(reason);
        if (!usable.ok && !exceptionApproved) {
          throw new VivaGuardError(400, 'REAGENT_BLOCKED', `${usable.reason} Consumption blocked.`);
        }
        if (lot.availableQty < qty) {
          throw new VivaGuardError(400, 'INSUFFICIENT_STOCK', `Available ${lot.availableQty} ${lot.unit} is less than requested ${qty} ${lot.unit}.`);
        }
        lot.availableQty = Number((lot.availableQty - qty).toFixed(4));
        if (lot.availableQty <= 0) lot.onboardStatus = 'DEPLETED';
        if (exceptionApproved && !usable.ok) lot.exceptionNote = `Authorized exception by ${actor.name}: ${reason}`;
        viva.reagentConsumptions.push({
          id: `vrcon-${crypto.randomUUID()}`,
          organisation_id: orgId,
          reagentLotPk: lot.id,
          reagentCode: lot.reagentCode,
          lotNumber: lot.lotNumber,
          movementType: action === 'ISSUE' ? 'ISSUE' : 'CONSUME',
          quantity: qty,
          unit: lot.unit,
          sampleId: str(req.body?.sampleId, 60),
          assayCode: str(req.body?.assayCode, 40),
          analyzerId: str(req.body?.analyzerId, 60),
          exceptionApprovedBy: exceptionApproved && !usable.ok ? actor.name : '',
          reason,
          recordedBy: actor.name,
          recordedAt: now,
        });
      } else {
        throw new VivaGuardError(400, 'INVALID_ACTION', `Unsupported reagent action: ${action}`);
      }

      lot.updatedAt = now;
      appendVivaAudit(viva, { orgId, entityType: 'REAGENT_LOT', entityId: lot.id, action, actor, reason });
      saveErpStore(db);
      res.json({ ok: true, success: true, reagentLot: lot });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Analyzer Registration & Operational Logs
  router.post('/viva/analyzers', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const equipmentId = str(req.body?.equipmentId, 60).toUpperCase();
      const equipmentName = str(req.body?.equipmentName, 140);
      const manufacturer = str(req.body?.manufacturer, 120);
      const model = str(req.body?.model, 120);
      if (!equipmentId || !equipmentName || !manufacturer || !model) {
        throw new VivaGuardError(400, 'MISSING_FIELDS', 'equipmentId, equipmentName, manufacturer, and model are required.');
      }
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      if (viva.analyzers.some((a) => a.organisation_id === orgId && a.equipmentId === equipmentId)) {
        throw new VivaGuardError(409, 'DUPLICATE_ANALYZER', `Analyzer ${equipmentId} already exists.`);
      }
      const now = new Date().toISOString();
      const analyzer: VivaAnalyzer = {
        id: `vanz-${crypto.randomUUID()}`,
        organisation_id: orgId,
        equipmentId,
        equipmentName,
        manufacturer,
        model,
        serialNumber: str(req.body?.serialNumber, 80),
        assetNumber: str(req.body?.assetNumber, 80),
        location: str(req.body?.location, 120),
        laboratory: str(req.body?.laboratory, 120) || getOrCreateVivaConfig(viva, orgId).defaultLaboratoryName,
        department: str(req.body?.department, 100),
        installationDate: str(req.body?.installationDate, 20),
        qualificationStatus: (str(req.body?.qualificationStatus, 30) || 'NOT_QUALIFIED') as VivaAnalyzer['qualificationStatus'],
        softwareVersion: str(req.body?.softwareVersion, 60),
        connectivityStatus: 'DISCONNECTED', // Never simulate a live physical instrument connection
        lastMaintenanceDate: str(req.body?.lastMaintenanceDate, 20),
        nextMaintenanceDate: str(req.body?.nextMaintenanceDate, 20),
        calibrationStatus: 'DUE',
        serviceProvider: str(req.body?.serviceProvider, 120),
        samplePositions: numOrNull(req.body?.samplePositions),
        auxiliaryPositions: numOrNull(req.body?.auxiliaryPositions),
        openChannels: numOrNull(req.body?.openChannels),
        channelMapping: Array.isArray(req.body?.channelMapping) ? req.body.channelMapping : [],
        workflowLogs: [],
        linkedSapPmId: str(req.body?.linkedSapPmId, 80),
        status: 'OFFLINE',
        createdBy: actor.name,
        createdAt: now,
        updatedAt: now,
      };
      viva.analyzers.push(analyzer);
      appendVivaAudit(viva, { orgId, entityType: 'ANALYZER', entityId: analyzer.id, action: 'CREATE', actor, afterSnapshot: { equipmentId, model } });
      saveErpStore(db);
      res.status(201).json({ ok: true, success: true, analyzer });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  router.post('/viva/analyzers/:id/workflow-log', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'edit', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const analyzer = viva.analyzers.find((a) => a.organisation_id === orgId && a.id === req.params.id);
      if (!analyzer) throw new VivaGuardError(404, 'ANALYZER_NOT_FOUND', 'Analyzer not found.');
      const stage = str(req.body?.stage, 40).toUpperCase() as VivaAnalyzerWorkflowStage;
      const note = str(req.body?.note, 400);
      if (!stage || !note) throw new VivaGuardError(400, 'MISSING_FIELDS', 'Operational stage and note are required.');
      const statusRaw = str(req.body?.status, 24).toUpperCase();
      const entry = {
        id: `vwlog-${crypto.randomUUID()}`,
        stage,
        note,
        status: (['OK', 'WARNING', 'ACTION_REQUIRED'].includes(statusRaw) ? statusRaw : 'OK') as 'OK' | 'WARNING' | 'ACTION_REQUIRED',
        actorName: actor.name,
        timestamp: new Date().toISOString(),
      };
      analyzer.workflowLogs.unshift(entry);
      if (analyzer.workflowLogs.length > 200) analyzer.workflowLogs.length = 200;
      if (req.body?.analyzerStatus) {
        const nextSt = str(req.body.analyzerStatus, 24).toUpperCase();
        if (['OFFLINE', 'MANUAL_READY', 'MAINTENANCE', 'DOWN'].includes(nextSt)) {
          analyzer.status = nextSt as VivaAnalyzer['status'];
        }
      }
      analyzer.updatedAt = entry.timestamp;
      appendVivaAudit(viva, { orgId, entityType: 'ANALYZER', entityId: analyzer.id, action: `WORKFLOW_${stage}`, actor, reason: note });
      saveErpStore(db);
      res.status(201).json({ ok: true, success: true, analyzer, log: entry });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Calibration Management
  router.post('/viva/calibrations', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const assay = viva.assays.find((a) => a.organisation_id === orgId && a.id === str(req.body?.assayPk));
      const analyzer = viva.analyzers.find((a) => a.organisation_id === orgId && a.id === str(req.body?.analyzerPk));
      const calibratorLot = str(req.body?.calibratorLot, 80);
      if (!assay || !analyzer || !calibratorLot) {
        throw new VivaGuardError(400, 'MISSING_FIELDS', 'Valid assayPk, analyzerPk, and calibratorLot are required.');
      }
      const now = new Date().toISOString();
      const cal: VivaCalibration = {
        id: `vcal-${crypto.randomUUID()}`,
        organisation_id: orgId,
        calibrationNumber: generateSeqId('VCAL'),
        assayPk: assay.id,
        assayCode: assay.assayCode,
        analyzerPk: analyzer.id,
        equipmentId: analyzer.equipmentId,
        calibratorLot,
        calibratorExpiry: str(req.body?.calibratorExpiry, 20),
        reagentLotPk: str(req.body?.reagentLotPk, 80),
        status: req.body?.resultSummary ? 'EXECUTED' : 'REQUESTED',
        instrumentSourceRef: str(req.body?.instrumentSourceRef, 120),
        resultSummary: str(req.body?.resultSummary, 400),
        executedBy: req.body?.resultSummary ? actor.name : '',
        executedAt: req.body?.resultSummary ? now : '',
        validUntil: str(req.body?.validUntil, 40),
        approvedByUserId: '',
        approvedByName: '',
        approvedAt: '',
        signatureRef: '',
        rejectionReason: '',
        createdAt: now,
        updatedAt: now,
      };
      viva.calibrations.push(cal);
      appendVivaAudit(viva, { orgId, entityType: 'CALIBRATION', entityId: cal.id, action: 'CREATE', actor, afterSnapshot: { calibrationNumber: cal.calibrationNumber, assayCode: cal.assayCode, calibratorLot } });
      saveErpStore(db);
      res.status(201).json({ ok: true, success: true, calibration: cal });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  router.post('/viva/calibrations/:id/approve', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'approve', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const config = getOrCreateVivaConfig(viva, orgId);
      const cal = viva.calibrations.find((c) => c.organisation_id === orgId && c.id === req.params.id);
      if (!cal) throw new VivaGuardError(404, 'CALIBRATION_NOT_FOUND', 'Calibration record not found.');
      const decision = str(req.body?.decision, 20).toUpperCase() === 'REJECT' ? 'REJECTED' : 'APPROVED';
      if (config.enforceMakerCheckerSoD && cal.executedBy && cal.executedBy === actor.name && !isSuperSuperAdmin(actor)) {
        throw new VivaGuardError(403, 'SOD_VIOLATION', 'Independent supervisor approval required: operator cannot approve their own calibration.');
      }
      verifyReauthPassword(actor, req.body?.reauthPassword, config.requirePasswordOnApproval);
      const now = new Date().toISOString();
      const proof = createFormalSignatureProof({
        organisationId: orgId,
        userId: actor.id,
        userName: actor.name,
        userRole: actor.roleTitle || actor.roleTemplate,
        recordId: cal.id,
        recordRef: cal.calibrationNumber,
        moduleKey: 'viva_proe',
        documentVersion: '1',
        meaning: decision === 'APPROVED' ? 'APPROVED' : 'REJECTED',
        documentSnapshot: { calibrationNumber: cal.calibrationNumber, assayCode: cal.assayCode, calibratorLot: cal.calibratorLot, resultSummary: cal.resultSummary },
        reasonForChange: str(req.body?.remarks, 240),
      });
      cal.status = decision;
      if (decision === 'APPROVED') {
        if (req.body?.validUntil) cal.validUntil = str(req.body.validUntil, 40);
        const analyzer = viva.analyzers.find((a) => a.id === cal.analyzerPk);
        if (analyzer) analyzer.calibrationStatus = 'VALID';
      } else {
        cal.rejectionReason = str(req.body?.remarks, 240) || 'Rejected during supervisor review.';
      }
      cal.approvedByUserId = actor.id;
      cal.approvedByName = actor.name;
      cal.approvedAt = now;
      cal.signatureRef = proof.signatureId;
      cal.updatedAt = now;
      appendVivaAudit(viva, { orgId, entityType: 'CALIBRATION', entityId: cal.id, action: decision, actor, reason: str(req.body?.remarks, 240), signatureRef: proof.signatureId });
      saveErpStore(db);
      res.json({ ok: true, success: true, calibration: cal, signatureId: proof.signatureId });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Quality Control Runs & Westgard Evaluation
  router.post('/viva/qc-runs', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const assay = viva.assays.find((a) => a.organisation_id === orgId && a.id === str(req.body?.assayPk));
      const analyzer = viva.analyzers.find((a) => a.organisation_id === orgId && a.id === str(req.body?.analyzerPk));
      const measuredValue = numOrNull(req.body?.measuredValue);
      const qcMaterialName = str(req.body?.qcMaterialName, 120);
      const qcLotNumber = str(req.body?.qcLotNumber, 80);
      const qcLevel = str(req.body?.qcLevel, 40);
      if (!assay || !analyzer || measuredValue === null || !qcMaterialName || !qcLotNumber || !qcLevel) {
        throw new VivaGuardError(400, 'MISSING_FIELDS', 'assayPk, analyzerPk, qcMaterialName, qcLotNumber, qcLevel, and numeric measuredValue are required.');
      }

      // Use explicitly configured mean/SD from assay master or request override — NEVER invent defaults!
      const configuredMean = numOrNull(req.body?.configuredMean) ?? assay.qcMean;
      const configuredSd = numOrNull(req.body?.configuredSd) ?? assay.qcSd;
      const recentZScores = viva.qcRuns
        .filter((q) => q.organisation_id === orgId && q.assayPk === assay.id && q.analyzerPk === analyzer.id && q.qcLevel === qcLevel && q.zScore !== null)
        .slice(-9)
        .map((q) => q.zScore as number);
      const evalRes = evaluateWestgardRules({
        measuredValue,
        configuredMean,
        configuredSd,
        enabledRules: assay.westgardRules,
        recentZScores,
      });

      const now = new Date().toISOString();
      let linkedDeviationRef = '';
      if (evalRes.status === 'OUT_OF_CONTROL') {
        const devNo = generateSeqId('DEV-VQC');
        linkedDeviationRef = devNo;
        db.deviations.push({
          id: `dev-${crypto.randomUUID()}`,
          organisation_id: orgId,
          devNumber: devNo,
          department: 'VIVA-ProE Toxicology Lab',
          batchOrRef: `${assay.assayCode} / ${qcLotNumber}`,
          severity: 'MAJOR',
          description: `VIVA-ProE QC Out-of-Control: ${assay.assayCode} (${evalRes.flags.join(', ')}). QC Lot ${qcLotNumber} (${qcLevel}) measured ${measuredValue} ${assay.units || ''} (z=${evalRes.zScore}) on ${analyzer.equipmentId}. Release of affected results is blocked pending investigation.`,
          rootCause: 'Pending QC Investigation',
          createdByUserId: actor.id,
          createdByName: actor.name,
          status: 'OPEN',
          reportedDate: now.slice(0, 10),
        });
      }

      const qcRun: VivaQcRun = {
        id: `vqc-${crypto.randomUUID()}`,
        organisation_id: orgId,
        qcRunNumber: generateSeqId('VQC'),
        qcMaterialName,
        qcLotNumber,
        qcLevel,
        assayPk: assay.id,
        assayCode: assay.assayCode,
        analyzerPk: analyzer.id,
        equipmentId: analyzer.equipmentId,
        reagentLotPk: str(req.body?.reagentLotPk, 80),
        measuredValue,
        units: str(req.body?.units, 40) || assay.units,
        configuredMean,
        configuredSd,
        zScore: evalRes.zScore,
        westgardFlags: evalRes.flags,
        evaluationStatus: evalRes.status,
        approvalStatus: 'PENDING_REVIEW',
        investigationNote: str(req.body?.investigationNote, 400),
        linkedDeviationRef,
        linkedCapaRef: str(req.body?.linkedCapaRef, 80),
        recordedByUserId: actor.id,
        recordedByName: actor.name,
        recordedAt: now,
        approvedByUserId: '',
        approvedByName: '',
        approvedAt: '',
        signatureRef: '',
      };
      viva.qcRuns.push(qcRun);
      appendVivaAudit(viva, { orgId, entityType: 'QC_RUN', entityId: qcRun.id, action: `RECORD_${evalRes.status}`, actor, afterSnapshot: { qcRunNumber: qcRun.qcRunNumber, measuredValue, zScore: evalRes.zScore, flags: evalRes.flags, linkedDeviationRef } });
      saveErpStore(db);
      res.status(201).json({ ok: true, success: true, qcRun });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  router.post('/viva/qc-runs/:id/approve', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'approve', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const config = getOrCreateVivaConfig(viva, orgId);
      const qc = viva.qcRuns.find((q) => q.organisation_id === orgId && q.id === req.params.id);
      if (!qc) throw new VivaGuardError(404, 'QC_NOT_FOUND', 'QC run not found.');
      const decision = str(req.body?.decision, 20).toUpperCase() === 'REJECT' ? 'REJECTED' : 'APPROVED';
      if (decision === 'APPROVED' && qc.evaluationStatus === 'OUT_OF_CONTROL') {
        throw new VivaGuardError(400, 'QC_OUT_OF_CONTROL', 'Out-of-control QC run cannot be approved. Complete investigation/CAPA and repeat QC.');
      }
      if (config.enforceMakerCheckerSoD && qc.recordedByUserId === actor.id && !isSuperSuperAdmin(actor)) {
        throw new VivaGuardError(403, 'SOD_VIOLATION', 'Independent reviewer required: QC analyst cannot approve their own QC run.');
      }
      verifyReauthPassword(actor, req.body?.reauthPassword, config.requirePasswordOnApproval);
      const now = new Date().toISOString();
      const proof = createFormalSignatureProof({
        organisationId: orgId,
        userId: actor.id,
        userName: actor.name,
        userRole: actor.roleTitle || actor.roleTemplate,
        recordId: qc.id,
        recordRef: qc.qcRunNumber,
        moduleKey: 'viva_proe',
        documentVersion: '1',
        meaning: decision === 'APPROVED' ? 'APPROVED' : 'REJECTED',
        documentSnapshot: { qcRunNumber: qc.qcRunNumber, measuredValue: qc.measuredValue, evaluationStatus: qc.evaluationStatus },
        reasonForChange: str(req.body?.remarks, 240),
      });
      qc.approvalStatus = decision;
      qc.investigationNote = str(req.body?.remarks, 400) || qc.investigationNote;
      qc.approvedByUserId = actor.id;
      qc.approvedByName = actor.name;
      qc.approvedAt = now;
      qc.signatureRef = proof.signatureId;
      appendVivaAudit(viva, { orgId, entityType: 'QC_RUN', entityId: qc.id, action: decision, actor, reason: str(req.body?.remarks, 240), signatureRef: proof.signatureId });
      saveErpStore(db);
      res.json({ ok: true, success: true, qcRun: qc, signatureId: proof.signatureId });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Sample Processing Queue (Pre-flight Assay / Reagent / Calibration / QC Checks)
  router.post('/viva/queue/enqueue', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const config = getOrCreateVivaConfig(viva, orgId);
      const testReq = viva.testRequests.find((r) => r.organisation_id === orgId && r.id === str(req.body?.testRequestPk));
      if (!testReq) throw new VivaGuardError(404, 'REQUEST_NOT_FOUND', 'Test request not found.');
      const assay = viva.assays.find((a) => a.organisation_id === orgId && a.id === testReq.assayPk);
      const analyzer = viva.analyzers.find((a) => a.organisation_id === orgId && a.id === str(req.body?.analyzerPk));
      const reagentLot = viva.reagentLots.find((l) => l.organisation_id === orgId && l.id === str(req.body?.reagentLotPk));
      const calibration = viva.calibrations.find((c) => c.organisation_id === orgId && c.id === str(req.body?.calibrationPk));
      const qcRun = viva.qcRuns.find((q) => q.organisation_id === orgId && q.id === str(req.body?.qcRunPk));

      const gates = evaluateAssayReleaseGates({ assay, reagentLot, calibration, qcRun, config });
      const now = new Date().toISOString();
      const item: VivaProcessingQueueItem = {
        id: `vq-${crypto.randomUUID()}`,
        organisation_id: orgId,
        queueNumber: generateSeqId('VQ'),
        testRequestPk: testReq.id,
        samplePk: testReq.samplePk,
        sampleId: testReq.sampleId,
        assayPk: testReq.assayPk,
        assayCode: testReq.assayCode,
        analyzerPk: analyzer?.id || '',
        equipmentId: analyzer?.equipmentId || '',
        reagentLotPk: reagentLot?.id || '',
        calibrationPk: calibration?.id || '',
        qcRunPk: qcRun?.id || '',
        priority: testReq.priority,
        positionSlot: str(req.body?.positionSlot, 20),
        dilutionFactor: numOrNull(req.body?.dilutionFactor),
        attemptNumber: viva.processingQueue.filter((q) => q.organisation_id === orgId && q.testRequestPk === testReq.id).length + 1,
        reagentCheckStatus: gates.reagentCheck,
        calibrationCheckStatus: gates.calibrationCheck,
        qcCheckStatus: gates.qcCheck,
        status: gates.canProcess ? 'QUEUED' : 'HOLD',
        holdReason: gates.blockers.join(' '),
        instrumentError: '',
        startedAt: '',
        completedAt: '',
        createdBy: actor.name,
        createdAt: now,
        updatedAt: now,
      };
      testReq.status = gates.canProcess ? 'QUEUED' : 'PENDING';
      viva.processingQueue.push(item);
      appendVivaAudit(viva, { orgId, entityType: 'PROCESSING_QUEUE', entityId: item.id, action: gates.canProcess ? 'QUEUED' : 'HOLD', actor, reason: item.holdReason });
      saveErpStore(db);
      res.status(201).json({ ok: true, success: true, queueItem: item, gates });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Instrument Message Ingestion (HL7 v2 / ASTM E1394 / CSV / JSON)
  router.post('/viva/messages/ingest', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const protocol = (str(req.body?.protocol, 24).toUpperCase() || 'CSV_IMPORT') as VivaMessageProtocol;
      if (!['HL7_V2', 'ASTM_E1394', 'CSV_IMPORT', 'JSON_IMPORT'].includes(protocol)) {
        throw new VivaGuardError(400, 'UNSUPPORTED_PROTOCOL', `Unsupported message protocol: ${protocol}`);
      }
      const rawPayload = String(req.body?.rawPayload || '').slice(0, 64_000);
      const sourceInstrumentId = str(req.body?.sourceInstrumentId, 80) || 'UNSPECIFIED';
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const config = getOrCreateVivaConfig(viva, orgId);

      const parsed = parseAndValidateInstrumentMessage({
        protocol,
        rawPayload,
        sourceInstrumentId,
        assayMappings: config.assayCodeMappings,
      });

      const isDup = viva.instrumentMessages.some(
        (m) => m.organisation_id === orgId && m.messageHash === parsed.messageHash
      );
      const now = new Date().toISOString();
      const status = isDup
        ? 'DUPLICATE'
        : parsed.validationErrors.length > 0
          ? 'REJECTED'
          : 'VALIDATED';

      const msg = {
        id: `vmsg-${crypto.randomUUID()}`,
        organisation_id: orgId,
        messageId: parsed.messageId,
        messageHash: parsed.messageHash,
        protocol,
        analyzerPk: str(req.body?.analyzerPk, 80),
        sourceInstrumentId,
        instrumentSampleId: parsed.instrumentSampleId,
        rawPayload,
        parsedRecords: parsed.parsedRecords,
        status: status as 'DUPLICATE' | 'REJECTED' | 'VALIDATED',
        validationErrors: isDup ? ['Duplicate message payload detected (identical SHA-256 hash).'] : parsed.validationErrors,
        ackCode: (isDup ? 'AR' : parsed.ackCode) as 'AA' | 'AE' | 'AR',
        retryCount: 0,
        importedAt: now,
        processedAt: status === 'VALIDATED' ? now : '',
      };
      viva.instrumentMessages.unshift(msg);
      appendVivaAudit(viva, {
        orgId,
        entityType: 'INSTRUMENT_MESSAGE',
        entityId: msg.id,
        action: `INGEST_${status}`,
        actor,
        reason: msg.validationErrors.join(' ') || `Parsed ${msg.parsedRecords.length} record(s) from ${protocol}.`,
      });
      saveErpStore(db);
      res.status(status === 'VALIDATED' ? 201 : status === 'DUPLICATE' ? 409 : 422).json({
        ok: status === 'VALIDATED',
        success: status === 'VALIDATED',
        code: status === 'VALIDATED' ? 'MESSAGE_VALIDATED' : status === 'DUPLICATE' ? 'DUPLICATE_MESSAGE' : 'INVALID_MESSAGE',
        message: msg,
      });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Controlled Manual / Message Result Entry
  router.post('/viva/results', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const sample = viva.samples.find((s) => s.organisation_id === orgId && s.id === str(req.body?.samplePk));
      const assay = viva.assays.find((a) => a.organisation_id === orgId && a.id === str(req.body?.assayPk));
      const resultValue = str(req.body?.resultValue, 120);
      if (!sample || !assay || !resultValue) {
        throw new VivaGuardError(400, 'MISSING_FIELDS', 'Valid samplePk, assayPk, and resultValue are required.');
      }
      const analyzer = viva.analyzers.find((a) => a.organisation_id === orgId && a.id === str(req.body?.analyzerPk));
      const reagentLot = viva.reagentLots.find((l) => l.organisation_id === orgId && l.id === str(req.body?.reagentLotPk));
      const now = new Date().toISOString();
      const numVal = Number(resultValue);
      const isNumeric = Number.isFinite(numVal);

      // Compute screening interpretation ONLY when an approved cutoff has been configured on the assay
      let interpretation = str(req.body?.interpretation, 160);
      const flags: string[] = Array.isArray(req.body?.flags) ? req.body.flags.map((f: unknown) => str(f, 30)).filter(Boolean) : [];
      if (!interpretation && isNumeric && assay.cutoffValue !== null && assay.cutoffOperator) {
        const above =
          assay.cutoffOperator === '>=' ? numVal >= assay.cutoffValue
            : assay.cutoffOperator === '>' ? numVal > assay.cutoffValue
              : assay.cutoffOperator === '<=' ? numVal <= assay.cutoffValue
                : numVal < assay.cutoffValue;
        interpretation =
          assay.testingPurpose === 'SCREENING'
            ? above
              ? 'PRESUMPTIVE_POSITIVE_SCREENING_ONLY'
              : 'NEGATIVE_SCREENING'
            : above
              ? 'ABOVE_DECISION_LIMIT'
              : 'BELOW_DECISION_LIMIT';
        if (above) flags.push('CUTOFF_FLAG');
      }

      const result: VivaTestResult = {
        id: `vres-${crypto.randomUUID()}`,
        organisation_id: orgId,
        resultNumber: generateSeqId('VRES'),
        samplePk: sample.id,
        sampleId: sample.sampleId,
        subjectId: sample.subjectId,
        testRequestPk: str(req.body?.testRequestPk, 80),
        assayPk: assay.id,
        assayCode: assay.assayCode,
        assayName: assay.assayName,
        category: assay.category,
        testingPurpose: assay.testingPurpose,
        resultValue,
        numericValue: isNumeric ? numVal : null,
        units: str(req.body?.units, 40) || assay.units,
        cutoffApplied: assay.cutoffValue,
        interpretation,
        flags,
        analyzerPk: analyzer?.id || '',
        equipmentId: analyzer?.equipmentId || '',
        reagentLotPk: reagentLot?.id || '',
        reagentLotNumber: reagentLot?.lotNumber || '',
        calibrationPk: str(req.body?.calibrationPk, 80),
        qcRunPk: str(req.body?.qcRunPk, 80),
        sourceMessagePk: str(req.body?.sourceMessagePk, 80),
        entryMode: (str(req.body?.entryMode, 30) || 'MANUAL_CONTROLLED') as VivaTestResult['entryMode'],
        dilutionFactor: numOrNull(req.body?.dilutionFactor),
        revision: 1,
        previousVersions: [],
        status: flags.includes('CUTOFF_FLAG') || flags.some((f) => /INVALID|ALERT/i.test(f)) ? 'FLAGGED' : 'COMPLETED',
        operatorUserId: actor.id,
        operatorName: actor.name,
        processedAt: now,
        technicalReviewerId: '',
        technicalReviewerName: '',
        technicalReviewedAt: '',
        approvedByUserId: '',
        approvedByName: '',
        approvedAt: '',
        signatureRef: '',
        correctionReason: '',
      };
      viva.testResults.push(result);
      appendVivaAudit(viva, { orgId, entityType: 'TEST_RESULT', entityId: result.id, action: 'CREATE', actor, afterSnapshot: { resultNumber: result.resultNumber, sampleId: sample.sampleId, assayCode: assay.assayCode, resultValue } });
      saveErpStore(db);
      res.status(201).json({ ok: true, success: true, result });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Result Correction (Preserves original version immutably!)
  router.post('/viva/results/:id/correct', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'edit', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const newValue = str(req.body?.resultValue, 120);
      const reason = str(req.body?.reason, 300);
      if (!newValue || !reason) {
        throw new VivaGuardError(400, 'REASON_REQUIRED', 'New resultValue and mandatory reason for correction are required.');
      }
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const result = viva.testResults.find((r) => r.organisation_id === orgId && r.id === req.params.id);
      if (!result) throw new VivaGuardError(404, 'RESULT_NOT_FOUND', 'Result not found.');
      const now = new Date().toISOString();

      // Archive previous version immutably before updating
      result.previousVersions.push({
        revision: result.revision,
        resultValue: result.resultValue,
        units: result.units,
        interpretation: result.interpretation,
        status: result.status,
        correctionReason: result.correctionReason,
        recordedBy: actor.name,
        recordedAt: now,
      });
      const before = { revision: result.revision, resultValue: result.resultValue };
      result.revision += 1;
      result.resultValue = newValue;
      const numVal = Number(newValue);
      result.numericValue = Number.isFinite(numVal) ? numVal : null;
      if (req.body?.interpretation !== undefined) result.interpretation = str(req.body.interpretation, 160);
      result.correctionReason = reason;
      result.status = 'CORRECTED';
      result.approvedByUserId = '';
      result.approvedByName = '';
      result.approvedAt = '';
      result.signatureRef = '';

      appendVivaAudit(viva, { orgId, entityType: 'TEST_RESULT', entityId: result.id, action: 'CORRECT', actor, reason, beforeSnapshot: before, afterSnapshot: { revision: result.revision, resultValue: newValue } });
      saveErpStore(db);
      res.json({ ok: true, success: true, result });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Technical Review
  router.post('/viva/results/:id/technical-review', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'edit', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const result = viva.testResults.find((r) => r.organisation_id === orgId && r.id === req.params.id);
      if (!result) throw new VivaGuardError(404, 'RESULT_NOT_FOUND', 'Result not found.');
      const now = new Date().toISOString();
      const remarks = str(req.body?.remarks, 300);
      result.technicalReviewerId = actor.id;
      result.technicalReviewerName = actor.name;
      result.technicalReviewedAt = now;
      result.status = 'UNDER_REVIEW';
      viva.resultReviews.push({
        id: `vrev-${crypto.randomUUID()}`,
        organisation_id: orgId,
        resultPk: result.id,
        stage: 'TECHNICAL_REVIEW',
        decision: 'APPROVED',
        reviewerUserId: actor.id,
        reviewerName: actor.name,
        reviewerRole: actor.roleTitle || actor.roleTemplate,
        remarks,
        passwordReverified: false,
        signatureRef: '',
        reviewedAt: now,
      });
      appendVivaAudit(viva, { orgId, entityType: 'TEST_RESULT', entityId: result.id, action: 'TECHNICAL_REVIEW', actor, reason: remarks });
      saveErpStore(db);
      res.json({ ok: true, success: true, result });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Independent Supervisor Final Approval & Release (Blocks invalid Cal/QC, enforces SoD + Password Re-Auth + 21 CFR Part 11 E-Sign)
  router.post('/viva/results/:id/approve', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'approve', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const config = getOrCreateVivaConfig(viva, orgId);
      const result = viva.testResults.find((r) => r.organisation_id === orgId && r.id === req.params.id);
      if (!result) throw new VivaGuardError(404, 'RESULT_NOT_FOUND', 'Result not found.');

      const decisionRaw = str(req.body?.decision, 20).toUpperCase();
      const decision: 'APPROVED' | 'RELEASED' | 'REJECTED' =
        decisionRaw === 'REJECT' || decisionRaw === 'REJECTED'
          ? 'REJECTED'
          : decisionRaw === 'RELEASE' || decisionRaw === 'RELEASED'
            ? 'RELEASED'
            : 'APPROVED';

      if (config.enforceMakerCheckerSoD && result.operatorUserId === actor.id && !isSuperSuperAdmin(actor)) {
        throw new VivaGuardError(403, 'SOD_VIOLATION', 'Segregation of duties enforced: operator who entered result cannot execute final approval.');
      }

      if (decision !== 'REJECTED') {
        const assay = viva.assays.find((a) => a.organisation_id === orgId && a.id === result.assayPk);
        const reagentLot = viva.reagentLots.find((l) => l.organisation_id === orgId && l.id === result.reagentLotPk);
        const calibration = viva.calibrations.find((c) => c.organisation_id === orgId && c.id === result.calibrationPk);
        const qcRun = viva.qcRuns.find((q) => q.organisation_id === orgId && q.id === result.qcRunPk);
        const gates = evaluateAssayReleaseGates({ assay, reagentLot, calibration, qcRun, config });
        if (!gates.canRelease) {
          throw new VivaGuardError(400, 'RELEASE_GATE_BLOCKED', `Result release blocked: ${gates.blockers.join(' ')}`);
        }
      }

      const passwordReverified = verifyReauthPassword(actor, req.body?.reauthPassword, config.requirePasswordOnApproval);
      const remarks = str(req.body?.remarks, 300);
      const now = new Date().toISOString();
      const proof = createFormalSignatureProof({
        organisationId: orgId,
        userId: actor.id,
        userName: actor.name,
        userRole: actor.roleTitle || actor.roleTemplate,
        recordId: result.id,
        recordRef: result.resultNumber,
        moduleKey: 'viva_proe',
        documentVersion: String(result.revision),
        meaning: decision === 'REJECTED' ? 'REJECTED' : 'APPROVED',
        documentSnapshot: {
          resultNumber: result.resultNumber,
          sampleId: result.sampleId,
          assayCode: result.assayCode,
          resultValue: result.resultValue,
          revision: result.revision,
        },
        reasonForChange: remarks || `Result ${decision}`,
      });

      result.status = decision;
      result.approvedByUserId = actor.id;
      result.approvedByName = actor.name;
      result.approvedAt = now;
      result.signatureRef = proof.signatureId;

      viva.resultReviews.push({
        id: `vrev-${crypto.randomUUID()}`,
        organisation_id: orgId,
        resultPk: result.id,
        stage: decision === 'REJECTED' ? 'REJECTION' : decision === 'RELEASED' ? 'RELEASE' : 'SUPERVISOR_APPROVAL',
        decision,
        reviewerUserId: actor.id,
        reviewerName: actor.name,
        reviewerRole: actor.roleTitle || actor.roleTemplate,
        remarks,
        passwordReverified,
        signatureRef: proof.signatureId,
        reviewedAt: now,
      });

      appendVivaAudit(viva, { orgId, entityType: 'TEST_RESULT', entityId: result.id, action: `FINAL_${decision}`, actor, reason: remarks, signatureRef: proof.signatureId });
      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'VIVA_PROE',
        action: decision === 'REJECTED' ? 'REJECT' : 'APPROVE',
        recordRef: `${result.resultNumber} (${result.assayCode})`,
        oldValue: result.status,
        newValue: `Signed ${decision} (${proof.signatureId})`,
        approvedByUserId: actor.id,
        approvedByName: actor.name,
        approvedAt: now,
        cfrPart11Meaning: `VIVA-ProE Result ${decision}`,
      });
      saveErpStore(db);
      res.json({ ok: true, success: true, result, signatureId: proof.signatureId });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Report Generation (Screening vs Confirmatory Disclaimer + Verification Hash)
  router.post('/viva/reports', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'print', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const sample = viva.samples.find((s) => s.organisation_id === orgId && s.id === str(req.body?.samplePk));
      if (!sample) throw new VivaGuardError(404, 'SAMPLE_NOT_FOUND', 'Sample not found.');
      const approvedResults = viva.testResults.filter(
        (r) => r.organisation_id === orgId && r.samplePk === sample.id && (r.status === 'APPROVED' || r.status === 'RELEASED')
      );
      if (approvedResults.length === 0) {
        throw new VivaGuardError(400, 'NO_APPROVED_RESULTS', 'Cannot generate laboratory report: at least one approved/released result is required.');
      }
      const existingCount = viva.reports.filter((rp) => rp.organisation_id === orgId && rp.samplePk === sample.id).length;
      const reportNumber = generateSeqId('VRPT');
      const now = new Date().toISOString();
      const verificationHash = crypto
        .createHash('sha256')
        .update(`${orgId}|${reportNumber}|${sample.sampleId}|${approvedResults.map((r) => `${r.id}:v${r.revision}:${r.signatureRef}`).join(',')}`)
        .digest('hex');

      const report: VivaLabReport = {
        id: `vrpt-${crypto.randomUUID()}`,
        organisation_id: orgId,
        reportNumber,
        samplePk: sample.id,
        sampleId: sample.sampleId,
        revision: existingCount + 1,
        resultIds: approvedResults.map((r) => r.id),
        containsScreening: approvedResults.some((r) => r.testingPurpose === 'SCREENING'),
        containsConfirmatory: approvedResults.some((r) => r.testingPurpose === 'CONFIRMATORY'),
        verificationHash,
        authorizedReviewerName: approvedResults[approvedResults.length - 1].approvedByName || actor.name,
        signatureRef: approvedResults[approvedResults.length - 1].signatureRef,
        edmsDocRef: str(req.body?.edmsDocRef, 80),
        generatedBy: actor.name,
        generatedAt: now,
      };
      viva.reports.unshift(report);
      appendVivaAudit(viva, { orgId, entityType: 'REPORT', entityId: report.id, action: 'GENERATE', actor, afterSnapshot: { reportNumber, verificationHash: verificationHash.slice(0, 16) } });
      saveErpStore(db);
      res.status(201).json({ ok: true, success: true, report });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Instrument Maintenance Logs (SAP PM linked)
  router.post('/viva/maintenance', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'add', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const analyzer = viva.analyzers.find((a) => a.organisation_id === orgId && a.id === str(req.body?.analyzerPk));
      const description = str(req.body?.description, 400);
      if (!analyzer || !description) {
        throw new VivaGuardError(400, 'MISSING_FIELDS', 'Valid analyzerPk and description are required.');
      }
      const now = new Date().toISOString();
      const maint: VivaMaintenanceLog = {
        id: `vmnt-${crypto.randomUUID()}`,
        organisation_id: orgId,
        analyzerPk: analyzer.id,
        equipmentId: analyzer.equipmentId,
        maintenanceType: (str(req.body?.maintenanceType, 30) || 'PREVENTIVE') as VivaMaintenanceLog['maintenanceType'],
        description,
        serviceProvider: str(req.body?.serviceProvider, 120),
        downtimeMinutes: Math.max(0, numOrNull(req.body?.downtimeMinutes) ?? 0),
        performedBy: actor.name,
        performedAt: str(req.body?.performedAt, 40) || now,
        nextDueDate: str(req.body?.nextDueDate, 20),
        status: (str(req.body?.status, 24) || 'COMPLETED') as VivaMaintenanceLog['status'],
        linkedSapPmOrder: str(req.body?.linkedSapPmOrder, 80),
        notes: str(req.body?.notes, 400),
      };
      viva.maintenanceLogs.unshift(maint);
      analyzer.lastMaintenanceDate = maint.performedAt.slice(0, 10);
      if (maint.nextDueDate) analyzer.nextMaintenanceDate = maint.nextDueDate;
      analyzer.updatedAt = now;
      appendVivaAudit(viva, { orgId, entityType: 'MAINTENANCE', entityId: maint.id, action: 'LOG', actor, reason: description });
      saveErpStore(db);
      res.status(201).json({ ok: true, success: true, maintenance: maint });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Configuration & Integration Settings
  router.patch('/viva/config', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'approve', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const current = getOrCreateVivaConfig(viva, orgId);
      const updated = {
        ...current,
        organisation_id: orgId,
        defaultLaboratoryName: str(req.body?.defaultLaboratoryName, 140) || current.defaultLaboratoryName,
        vendorConfirmationNote: str(req.body?.vendorConfirmationNote, 400) || current.vendorConfirmationNote,
        requirePasswordOnApproval: req.body?.requirePasswordOnApproval !== undefined ? Boolean(req.body.requirePasswordOnApproval) : current.requirePasswordOnApproval,
        enforceMakerCheckerSoD: req.body?.enforceMakerCheckerSoD !== undefined ? Boolean(req.body.enforceMakerCheckerSoD) : current.enforceMakerCheckerSoD,
        blockExpiredReagents: req.body?.blockExpiredReagents !== undefined ? Boolean(req.body.blockExpiredReagents) : current.blockExpiredReagents,
        blockUnvalidatedAssays: req.body?.blockUnvalidatedAssays !== undefined ? Boolean(req.body.blockUnvalidatedAssays) : current.blockUnvalidatedAssays,
        blockInvalidCalibration: req.body?.blockInvalidCalibration !== undefined ? Boolean(req.body.blockInvalidCalibration) : current.blockInvalidCalibration,
        blockFailedQc: req.body?.blockFailedQc !== undefined ? Boolean(req.body.blockFailedQc) : current.blockFailedQc,
        enabledProtocols: Array.isArray(req.body?.enabledProtocols)
          ? req.body.enabledProtocols.filter((p: unknown) => ['HL7_V2', 'ASTM_E1394', 'CSV_IMPORT', 'JSON_IMPORT'].includes(String(p)))
          : current.enabledProtocols,
        assayCodeMappings: Array.isArray(req.body?.assayCodeMappings)
          ? req.body.assayCodeMappings
              .map((m: Record<string, unknown>) => ({
                instrumentCode: str(m?.instrumentCode, 60),
                assayCode: str(m?.assayCode, 40),
                unitMapping: str(m?.unitMapping, 40),
              }))
              .filter((m: { instrumentCode: string; assayCode: string }) => m.instrumentCode && m.assayCode)
          : current.assayCodeMappings,
        updatedBy: actor.name,
        updatedAt: new Date().toISOString(),
      };
      const idx = viva.configs.findIndex((c) => c.organisation_id === orgId);
      if (idx >= 0) viva.configs[idx] = updated;
      else viva.configs.push(updated);
      appendVivaAudit(viva, { orgId, entityType: 'CONFIG', entityId: orgId, action: 'UPDATE', actor });
      saveErpStore(db);
      res.json({ ok: true, success: true, config: updated });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Queue item transition (start, repeat, dilute, instrument error, complete, cancel)
  router.post('/viva/queue/:id/transition', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'edit', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const item = viva.processingQueue.find((q) => q.organisation_id === orgId && q.id === req.params.id);
      if (!item) throw new VivaGuardError(404, 'QUEUE_ITEM_NOT_FOUND', 'Processing queue entry not found.');
      const nextStatus = str(req.body?.status, 24).toUpperCase();
      if (!['QUEUED', 'HOLD', 'PROCESSING', 'COMPLETED', 'ERROR', 'REPROCESSING', 'CANCELLED'].includes(nextStatus)) {
        throw new VivaGuardError(400, 'INVALID_STATUS', `Unsupported queue status: ${nextStatus}`);
      }
      const now = new Date().toISOString();
      item.status = nextStatus as VivaProcessingQueueItem['status'];
      if (nextStatus === 'PROCESSING' || nextStatus === 'REPROCESSING') {
        item.startedAt = now;
        if (nextStatus === 'REPROCESSING') item.attemptNumber += 1;
      }
      if (nextStatus === 'COMPLETED') item.completedAt = now;
      if (req.body?.dilutionFactor !== undefined) item.dilutionFactor = numOrNull(req.body.dilutionFactor);
      if (req.body?.instrumentError !== undefined) item.instrumentError = str(req.body.instrumentError, 300);
      if (req.body?.holdReason !== undefined) item.holdReason = str(req.body.holdReason, 300);
      item.updatedAt = now;

      const testReq = viva.testRequests.find((r) => r.organisation_id === orgId && r.id === item.testRequestPk);
      if (testReq) {
        if (nextStatus === 'PROCESSING' || nextStatus === 'REPROCESSING') testReq.status = 'PROCESSING';
        else if (nextStatus === 'COMPLETED') testReq.status = 'COMPLETED';
        else if (nextStatus === 'CANCELLED') testReq.status = 'CANCELLED';
      }

      appendVivaAudit(viva, {
        orgId,
        entityType: 'PROCESSING_QUEUE',
        entityId: item.id,
        action: `TRANSITION_${nextStatus}`,
        actor,
        reason: item.instrumentError || item.holdReason || str(req.body?.reason, 200),
      });
      saveErpStore(db);
      res.json({ ok: true, success: true, queueItem: item });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Failed Instrument Message Retry
  router.post('/viva/messages/:id/retry', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'edit', res)) return;
    try {
      const orgId = resolveEffectiveOrg(actor, str(req.body?.orgId));
      const db = getErpStoreSync();
      const viva = ensureVivaState(db);
      const config = getOrCreateVivaConfig(viva, orgId);
      const msg = viva.instrumentMessages.find((m) => m.organisation_id === orgId && m.id === req.params.id);
      if (!msg) throw new VivaGuardError(404, 'MESSAGE_NOT_FOUND', 'Instrument message not found.');
      if (msg.status === 'DUPLICATE') {
        throw new VivaGuardError(409, 'DUPLICATE_MESSAGE', 'Duplicate messages cannot be retried.');
      }
      const parsed = parseAndValidateInstrumentMessage({
        protocol: msg.protocol,
        rawPayload: msg.rawPayload,
        sourceInstrumentId: msg.sourceInstrumentId,
        assayMappings: config.assayCodeMappings,
      });
      msg.retryCount += 1;
      msg.parsedRecords = parsed.parsedRecords;
      msg.validationErrors = parsed.validationErrors;
      msg.ackCode = parsed.ackCode;
      msg.status = parsed.validationErrors.length === 0 ? 'VALIDATED' : 'FAILED_RETRY';
      msg.processedAt = new Date().toISOString();
      appendVivaAudit(viva, {
        orgId,
        entityType: 'INSTRUMENT_MESSAGE',
        entityId: msg.id,
        action: `RETRY_${msg.status}`,
        actor,
        reason: `Retry attempt #${msg.retryCount}`,
      });
      saveErpStore(db);
      res.json({ ok: msg.status === 'VALIDATED', success: msg.status === 'VALIDATED', message: msg });
    } catch (err) {
      handleVivaError(res, err);
    }
  });

  // Read-only Hash-Chained Audit Trail & Live Integrity Check
  router.get('/viva/audit-events', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!requirePriv(actor, 'view', res)) return;
    const orgId = resolveEffectiveOrg(actor, str(req.query.orgId));
    const db = getErpStoreSync();
    const viva = ensureVivaState(db);
    const events = viva.auditEvents.filter((e) => e.organisation_id === orgId);
    res.json({
      ok: true,
      success: true,
      organisationId: orgId,
      integrity: verifyVivaAuditIntegrity(events),
      events: [...events].reverse().slice(0, 500),
    });
  });
}
