import crypto from 'node:crypto';
import type { NextFunction, Request, Response, Router } from 'express';
import type { ErpUser, ModuleKey } from '../src/types/erp.ts';
import type {
  ComplianceAssessmentStatus,
  ComplianceAuditFinding,
  ComplianceAuditPlan,
  ComplianceControlAssessment,
  ComplianceEvidenceItem,
  ComplianceTestEvidence,
  ComplianceValidationRecord,
  DataCategoryKey,
  IndustrySectorKey,
  JurisdictionKey,
  OtScadaSecurityAsset,
  PrivacyBreachRecord,
  PrivacyDataAsset,
  PrivacySubjectRequest,
  RegulatoryChangeRecord,
  SoftwareCategoryKey,
  ThirdPartyComplianceRecord,
  ValidationArtifactStage,
} from '../src/types/globalCompliance.ts';
import {
  GLOBAL_REGULATORY_LIBRARY,
  INDUSTRY_SECTOR_OPTIONS,
  JURISDICTION_OPTIONS,
  getRegulatoryEntryById,
} from '../src/config/globalRegulatoryLibrary.config.ts';
import {
  appendServerAudit,
  getErpStoreSync,
  getStoreBackupMeta,
  isSuperSuperAdmin,
  saveErpStore,
  verifyAuditTrailIntegrity,
} from './erpStore.ts';
import { createFormalSignatureProof } from './esignService.ts';
import {
  ComplianceGuardError,
  buildApplicabilityMatrix,
  computeTenDimensionScores,
  ensureGlobalComplianceState,
  generateGrcId,
  getOrCreateOrgComplianceProfile,
} from './globalComplianceEngine.ts';
import { mirrorGrcRowToPostgres } from './globalCompliancePgSync.ts';

interface AuthedRequest extends Request {
  authUser?: ErpUser;
}

export interface GlobalComplianceRouteDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  resolveEffectiveOrg: (actor: ErpUser, requestedOrgId?: string) => string;
}

function canViewGrc(actor: ErpUser): boolean {
  return Boolean(actor && actor.status === 'ACTIVE');
}

function canManageGrc(actor: ErpUser): boolean {
  return Boolean(
    isSuperSuperAdmin(actor) ||
      actor.isSuperAdmin ||
      actor.isSuperDeveloper ||
      ['SUPER_ADMIN', 'QA_HEAD', 'DEPARTMENT_MANAGER', 'AUDITOR_QA'].includes(actor.roleTemplate)
  );
}

function canApproveOrCloseGrc(actor: ErpUser): boolean {
  return Boolean(
    isSuperSuperAdmin(actor) ||
      actor.isSuperAdmin ||
      actor.isSuperDeveloper ||
      ['SUPER_ADMIN', 'QA_HEAD', 'AUDITOR_QA'].includes(actor.roleTemplate)
  );
}

function handleGrcError(res: Response, err: unknown): void {
  if (err instanceof ComplianceGuardError) {
    res.status(err.statusCode).json({ ok: false, code: err.code, error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected compliance service error.';
  res.status(500).json({ ok: false, code: 'GRC_INTERNAL_ERROR', error: msg.slice(0, 260) });
}

function safeUrlOrDefault(raw: string): string {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    // fallback empty
  }
  return 'https://www.iso.org/';
}

export function mountGlobalComplianceRoutes(router: Router, deps: GlobalComplianceRouteDeps): void {
  const { requireAuth, resolveEffectiveOrg } = deps;

  // Complete dashboard overview (role-scoped, 3-layer matrix, 10D scoring, live signals)
  router.get('/grc/overview', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canViewGrc(actor)) {
        res.status(403).json({ ok: false, code: 'FORBIDDEN', error: 'Access denied.' });
        return;
      }
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const profile = getOrCreateOrgComplianceProfile(db, orgId, actor);
      const state = ensureGlobalComplianceState(db);
      const scopedLogs = db.auditLogs.filter((l) => l.organisation_id === orgId);
      const auditChain = verifyAuditTrailIntegrity(scopedLogs);
      const backupMeta = getStoreBackupMeta();

      const matrix = buildApplicabilityMatrix(db, orgId, profile);
      const scoring = computeTenDimensionScores(db, orgId, profile, matrix, auditChain, backupMeta);

      const nowMs = Date.now();
      const evidenceItems = state.evidenceItems.filter((e) => e.organisation_id === orgId);
      const expiredEvidenceCount = evidenceItems.filter(
        (e) => e.validUntil && new Date(e.validUntil).getTime() < nowMs
      ).length;
      const openFindings = state.auditFindings.filter(
        (f) => f.organisation_id === orgId && f.status !== 'CLOSED'
      );
      const criticalOtExposures = state.otAssets.filter(
        (a) => a.organisation_id === orgId && a.publicInternetExposed
      ).length;
      const openDsrs = state.privacyRequests.filter(
        (r) => r.organisation_id === orgId && (r.status === 'OPEN' || r.status === 'IN_PROGRESS')
      ).length;
      const pendingChanges = state.regulatoryChanges.filter(
        (c) => c.organisation_id === orgId && c.status !== 'APPROVED_CLOSED' && c.status !== 'NOT_APPLICABLE'
      ).length;

      const summary = {
        totalLibraryEntries: GLOBAL_REGULATORY_LIBRARY.length,
        applicableCount: matrix.filter((m) => m.applicable).length,
        notApplicableCount: matrix.filter((m) => !m.applicable).length,
        byLayer: {
          GLOBAL_CORE: matrix.filter((m) => m.layer === 'GLOBAL_CORE' && m.applicable).length,
          INDUSTRY: matrix.filter((m) => m.layer === 'INDUSTRY' && m.applicable).length,
          COUNTRY: matrix.filter((m) => m.layer === 'COUNTRY' && m.applicable).length,
        },
        openFindingsCount: openFindings.length,
        criticalFindingsCount: openFindings.filter((f) => f.severity === 'CRITICAL').length,
        expiredEvidenceCount,
        openDsrCount: openDsrs,
        pendingRegulatoryChangesCount: pendingChanges,
        criticalOtExposures,
        validationArtifactsCount: state.validationRecords.filter((v) => v.organisation_id === orgId).length,
        testEvidenceCount: state.testEvidence.filter((t) => t.organisation_id === orgId).length,
      };

      saveErpStore(db);
      res.json({
        ok: true,
        organisationId: orgId,
        viewerRole: actor.roleTemplate,
        canManage: canManageGrc(actor),
        canApprove: canApproveOrCloseGrc(actor),
        profile,
        summary,
        matrix,
        dimensions: scoring.dimensions,
        liveTechnicalSignals: scoring.liveTechnicalSignals,
        disclaimer: scoring.disclaimer,
        sectors: INDUSTRY_SECTOR_OPTIONS,
        jurisdictions: JURISDICTION_OPTIONS,
      });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  // Global Regulatory Library (filterable, authoritative metadata only)
  router.get('/grc/library', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const layer = String(req.query.layer || '').toUpperCase();
      const sector = String(req.query.sector || '').toUpperCase();
      const jurisdiction = String(req.query.jurisdiction || '').toUpperCase();
      const q = String(req.query.q || '').trim().toLowerCase();

      const entries = GLOBAL_REGULATORY_LIBRARY.filter((e) => {
        if (layer && e.layer !== layer) return false;
        if (sector && !e.industrySectors.includes(sector as IndustrySectorKey)) return false;
        if (jurisdiction && !e.jurisdictions.includes(jurisdiction as JurisdictionKey)) return false;
        if (
          q &&
          !e.name.toLowerCase().includes(q) &&
          !e.identifier.toLowerCase().includes(q) &&
          !e.authority.toLowerCase().includes(q) &&
          !e.scope.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
      res.json({ ok: true, total: entries.length, entries });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  // Update tenant Compliance Profile (recomputes 3-layer Applicability Matrix)
  router.put('/grc/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canManageGrc(actor)) {
        throw new ComplianceGuardError(403, 'FORBIDDEN', 'Only Admin, Compliance Officer, QA Head, or Manager may update compliance profile.');
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const db = getErpStoreSync();
      const profile = getOrCreateOrgComplianceProfile(db, orgId, actor);

      if (body.primaryCountry) profile.primaryCountry = String(body.primaryCountry).toUpperCase() as JurisdictionKey;
      if (Array.isArray(body.operatingJurisdictions)) profile.operatingJurisdictions = body.operatingJurisdictions.map((x) => String(x).toUpperCase() as JurisdictionKey);
      if (Array.isArray(body.operatingStates)) profile.operatingStates = body.operatingStates.map((x) => String(x).trim()).filter(Boolean);
      if (Array.isArray(body.industrySectors) && body.industrySectors.length > 0) {
        profile.industrySectors = body.industrySectors.map((x) => String(x).toUpperCase() as IndustrySectorKey);
      }
      if (body.organisationType !== undefined) profile.organisationType = String(body.organisationType).slice(0, 120);
      if (body.businessActivities !== undefined) profile.businessActivities = String(body.businessActivities).slice(0, 400);
      if (body.productsOrServices !== undefined) profile.productsOrServices = String(body.productsOrServices).slice(0, 400);
      if (Array.isArray(body.softwareCategoriesInUse)) profile.softwareCategoriesInUse = body.softwareCategoriesInUse.map(String) as SoftwareCategoryKey[];
      if (Array.isArray(body.modulesInUse)) profile.modulesInUse = body.modulesInUse.map(String) as ModuleKey[];
      if (Array.isArray(body.dataCategoriesProcessed)) profile.dataCategoriesProcessed = body.dataCategoriesProcessed.map(String) as DataCategoryKey[];
      if (Array.isArray(body.customerLocations)) profile.customerLocations = body.customerLocations.map(String) as JurisdictionKey[];
      if (Array.isArray(body.employeeLocations)) profile.employeeLocations = body.employeeLocations.map(String) as JurisdictionKey[];
      if (body.handlesPaymentCardData !== undefined) profile.handlesPaymentCardData = Boolean(body.handlesPaymentCardData);
      if (body.handlesMedicalDevices !== undefined) profile.handlesMedicalDevices = Boolean(body.handlesMedicalDevices);
      if (body.operatesOtScada !== undefined) profile.operatesOtScada = Boolean(body.operatesOtScada);
      if (body.requiresGxpValidation !== undefined) profile.requiresGxpValidation = Boolean(body.requiresGxpValidation);
      if (Array.isArray(body.contractualFrameworks)) profile.contractualFrameworks = body.contractualFrameworks.map(String);
      if (body.complianceOfficerName !== undefined) profile.complianceOfficerName = String(body.complianceOfficerName).slice(0, 120);
      profile.updatedBy = actor.name;
      profile.updatedAt = new Date().toISOString();

      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'Global Compliance',
        action: 'UPDATE',
        recordRef: orgId,
        oldValue: 'PREVIOUS_PROFILE',
        newValue: profile.industrySectors.join(','),
        reasonForChange: 'Updated organisation jurisdiction/industry/data compliance applicability profile',
      });
      saveErpStore(db);
      void mirrorGrcRowToPostgres(
        'grc_org_profiles',
        {
          organisation_id: profile.organisation_id,
          primary_country: profile.primaryCountry,
          operating_jurisdictions: profile.operatingJurisdictions,
          operating_states: profile.operatingStates,
          industry_sectors: profile.industrySectors,
          organisation_type: profile.organisationType,
          business_activities: profile.businessActivities,
          products_or_services: profile.productsOrServices,
          software_categories: profile.softwareCategoriesInUse,
          modules_in_use: profile.modulesInUse,
          data_categories: profile.dataCategoriesProcessed,
          customer_locations: profile.customerLocations,
          employee_locations: profile.employeeLocations,
          handles_payment_card_data: profile.handlesPaymentCardData,
          handles_medical_devices: profile.handlesMedicalDevices,
          operates_ot_scada: profile.operatesOtScada,
          requires_gxp_validation: profile.requiresGxpValidation,
          contractual_frameworks: profile.contractualFrameworks,
          compliance_officer_name: profile.complianceOfficerName,
          updated_by: profile.updatedBy,
          updated_at: profile.updatedAt,
        },
        'organisation_id'
      );

      const matrix = buildApplicabilityMatrix(db, orgId, profile);
      res.json({ ok: true, profile, matrix });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  // Control assessments & Evidence items
  router.get('/grc/controls', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const db = getErpStoreSync();
      const state = ensureGlobalComplianceState(db);
      const assessments = state.controlAssessments.filter((a) => a.organisation_id === orgId);
      const evidence = state.evidenceItems.filter((e) => e.organisation_id === orgId);
      res.json({ ok: true, assessments, evidence });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/controls/assess', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canManageGrc(actor)) {
        throw new ComplianceGuardError(403, 'FORBIDDEN', 'Authorised compliance role required.');
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const regulationId = String(body.regulationId || '').trim();
      const controlId = String(body.controlId || '').trim();
      const status = String(body.status || 'NOT_ASSESSED').toUpperCase() as ComplianceAssessmentStatus;
      const evidenceIds = Array.isArray(body.evidenceIds) ? body.evidenceIds.map(String).filter(Boolean) : [];
      const reg = getRegulatoryEntryById(regulationId);
      if (!reg || !reg.controls.some((c) => c.controlId === controlId)) {
        throw new ComplianceGuardError(400, 'INVALID_CONTROL', 'Unknown regulation or control identifier.');
      }

      const db = getErpStoreSync();
      const state = ensureGlobalComplianceState(db);

      // CRITICAL: Never allow green COMPLIANT without verified, unexpired evidence!
      if (status === 'COMPLIANT') {
        const nowMs = Date.now();
        const validEv = evidenceIds.filter((id) => {
          const ev = state.evidenceItems.find((e) => e.id === id && e.organisation_id === orgId);
          return ev && ev.verified && (!ev.validUntil || new Date(ev.validUntil).getTime() >= nowMs);
        });
        if (validEv.length === 0) {
          throw new ComplianceGuardError(
            400,
            'EVIDENCE_REQUIRED',
            'A control cannot be marked COMPLIANT without at least one verified, unexpired evidence item attached.'
          );
        }
      }

      const now = new Date().toISOString();
      let record = state.controlAssessments.find(
        (a) => a.organisation_id === orgId && a.regulationId === regulationId && a.controlId === controlId
      );
      if (record) {
        record.status = status;
        record.ownerName = String(body.ownerName || record.ownerName || actor.name).slice(0, 120);
        record.justification = body.justification ? String(body.justification).slice(0, 600) : record.justification;
        record.evidenceIds = evidenceIds;
        record.nextReviewDate = body.nextReviewDate ? String(body.nextReviewDate) : record.nextReviewDate;
        record.lastReviewedAt = now;
        if (status === 'COMPLIANT') {
          record.verifiedBy = actor.name;
          record.verifiedAt = now;
        }
        record.updatedBy = actor.name;
        record.updatedAt = now;
      } else {
        record = {
          id: generateGrcId('grca'),
          organisation_id: orgId,
          regulationId,
          controlId,
          status,
          ownerName: String(body.ownerName || actor.name).slice(0, 120),
          justification: body.justification ? String(body.justification).slice(0, 600) : undefined,
          evidenceIds,
          lastReviewedAt: now,
          nextReviewDate: body.nextReviewDate ? String(body.nextReviewDate) : undefined,
          verifiedBy: status === 'COMPLIANT' ? actor.name : undefined,
          verifiedAt: status === 'COMPLIANT' ? now : undefined,
          updatedBy: actor.name,
          updatedAt: now,
        };
        state.controlAssessments.unshift(record);
      }

      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'Global Compliance',
        action: 'UPDATE',
        recordRef: `${regulationId}:${controlId}`,
        oldValue: 'ASSESSMENT',
        newValue: status,
        reasonForChange: String(body.justification || `Control assessed as ${status}`).slice(0, 200),
      });
      saveErpStore(db);
      void mirrorGrcRowToPostgres(
        'grc_control_assessments',
        {
          id: record.id,
          organisation_id: record.organisation_id,
          regulation_id: record.regulationId,
          control_id: record.controlId,
          status: record.status,
          owner_name: record.ownerName,
          justification: record.justification ?? null,
          evidence_ids: record.evidenceIds,
          last_reviewed_at: record.lastReviewedAt ?? null,
          next_review_date: record.nextReviewDate ?? null,
          verified_by: record.verifiedBy ?? null,
          verified_at: record.verifiedAt ?? null,
          updated_by: record.updatedBy,
          updated_at: record.updatedAt,
        },
        'id'
      );
      res.json({ ok: true, assessment: record });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/evidence', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canManageGrc(actor)) {
        throw new ComplianceGuardError(403, 'FORBIDDEN', 'Authorised compliance role required.');
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const regulationId = String(body.regulationId || '').trim();
      const title = String(body.title || '').trim().slice(0, 160);
      const referenceCode = String(body.referenceCode || '').trim().slice(0, 100);
      if (!regulationId || !title || !referenceCode) {
        throw new ComplianceGuardError(400, 'MISSING_FIELDS', 'regulationId, title, and referenceCode are required.');
      }
      const now = new Date().toISOString();
      const sha256 = crypto.createHash('sha256').update(`${orgId}:${regulationId}:${referenceCode}:${title}`).digest('hex');
      const item: ComplianceEvidenceItem = {
        id: generateGrcId('grcev'),
        organisation_id: orgId,
        regulationId,
        controlId: body.controlId ? String(body.controlId) : undefined,
        title,
        evidenceType: (String(body.evidenceType || 'DOCUMENT').toUpperCase() as ComplianceEvidenceItem['evidenceType']),
        referenceCode,
        storageRef: body.storageRef ? String(body.storageRef).slice(0, 260) : undefined,
        validUntil: body.validUntil ? String(body.validUntil) : undefined,
        sha256,
        uploadedByUserId: actor.id,
        uploadedByName: actor.name,
        verified: false,
        createdAt: now,
      };
      const db = getErpStoreSync();
      ensureGlobalComplianceState(db).evidenceItems.unshift(item);
      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'Global Compliance',
        action: 'CREATE',
        recordRef: item.id,
        oldValue: '',
        newValue: `${item.referenceCode}:UNVERIFIED`,
        reasonForChange: `Uploaded evidence "${title}" (${referenceCode}) for ${regulationId}`,
      });
      saveErpStore(db);
      void mirrorGrcRowToPostgres(
        'grc_evidence_items',
        {
          id: item.id,
          organisation_id: item.organisation_id,
          regulation_id: item.regulationId,
          control_id: item.controlId ?? null,
          title: item.title,
          evidence_type: item.evidenceType,
          reference_code: item.referenceCode,
          storage_ref: item.storageRef ?? null,
          valid_until: item.validUntil ?? null,
          sha256: item.sha256 ?? null,
          uploaded_by_user_id: item.uploadedByUserId,
          uploaded_by_name: item.uploadedByName,
          verified: item.verified,
          created_at: item.createdAt,
        },
        'id'
      );
      res.status(201).json({ ok: true, evidence: item });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  // Maker-Checker verification of evidence item
  router.post('/grc/evidence/:id/verify', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canApproveOrCloseGrc(actor)) {
        throw new ComplianceGuardError(403, 'FORBIDDEN', 'Only Admin, QA Head, or Auditor may verify compliance evidence.');
      }
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const db = getErpStoreSync();
      const item = ensureGlobalComplianceState(db).evidenceItems.find(
        (e) => e.id === req.params.id && e.organisation_id === orgId
      );
      if (!item) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Evidence item not found.' });
        return;
      }
      if (item.uploadedByUserId === actor.id && !isSuperSuperAdmin(actor)) {
        throw new ComplianceGuardError(403, 'MAKER_CHECKER_VIOLATION', 'Evidence verifier must be different from uploader.');
      }
      item.verified = true;
      item.verifiedBy = actor.name;
      item.verifiedAt = new Date().toISOString();
      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'Global Compliance',
        action: 'APPROVE',
        recordRef: item.id,
        oldValue: 'UNVERIFIED',
        newValue: 'VERIFIED',
        reasonForChange: `Verified evidence "${item.title}"`,
      });
      saveErpStore(db);
      res.json({ ok: true, evidence: item });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  // CSV / CSA Validation Workspace (URS → FS → DS → Risk → RTM → IQ/OQ/PQ → VSR)
  router.get('/grc/validation', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const records = ensureGlobalComplianceState(getErpStoreSync()).validationRecords.filter(
        (v) => v.organisation_id === orgId
      );
      res.json({ ok: true, records });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/validation', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canManageGrc(actor)) {
        throw new ComplianceGuardError(403, 'FORBIDDEN', 'Authorised role required.');
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const title = String(body.title || '').trim().slice(0, 160);
      const artifactRef = String(body.artifactRef || '').trim().slice(0, 80);
      if (!title || !artifactRef) {
        throw new ComplianceGuardError(400, 'MISSING_FIELDS', 'title and artifactRef are required.');
      }
      const now = new Date().toISOString();
      const rec: ComplianceValidationRecord = {
        id: generateGrcId('grcval'),
        organisation_id: orgId,
        systemName: String(body.systemName || 'Dharmendra.ai Studio ERP').slice(0, 120),
        moduleKey: String(body.moduleKey || 'qm') as ModuleKey,
        gampCategory: String(body.gampCategory || 'CAT_4') as ComplianceValidationRecord['gampCategory'],
        softwareVersion: String(body.softwareVersion || '1.0').slice(0, 40),
        stage: String(body.stage || 'URS').toUpperCase() as ValidationArtifactStage,
        artifactRef,
        title,
        linkedRequirementId: body.linkedRequirementId ? String(body.linkedRequirementId).slice(0, 80) : undefined,
        summary: String(body.summary || '').slice(0, 1200),
        status: 'DRAFT',
        createdByUserId: actor.id,
        createdByName: actor.name,
        nextReviewDate: body.nextReviewDate ? String(body.nextReviewDate) : undefined,
        createdAt: now,
        updatedAt: now,
      };
      const db = getErpStoreSync();
      ensureGlobalComplianceState(db).validationRecords.unshift(rec);
      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'CSV / Validation',
        action: 'CREATE',
        recordRef: rec.artifactRef,
        oldValue: '',
        newValue: `${rec.stage}:DRAFT`,
        reasonForChange: `Created ${rec.stage} (${rec.gampCategory}): ${rec.title}`,
      });
      saveErpStore(db);
      res.status(201).json({ ok: true, record: rec });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/validation/:id/approve', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canApproveOrCloseGrc(actor)) {
        throw new ComplianceGuardError(403, 'FORBIDDEN', 'Only QA Head, Auditor, or Admin may approve validation artifacts.');
      }
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const db = getErpStoreSync();
      const rec = ensureGlobalComplianceState(db).validationRecords.find(
        (v) => v.id === req.params.id && v.organisation_id === orgId
      );
      if (!rec) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Validation artifact not found.' });
        return;
      }
      if (rec.createdByUserId === actor.id && !isSuperSuperAdmin(actor)) {
        throw new ComplianceGuardError(403, 'MAKER_CHECKER_VIOLATION', 'Approver must differ from author.');
      }
      const proof = createFormalSignatureProof({
        organisationId: orgId,
        userId: actor.id,
        userName: actor.name,
        userRole: actor.roleTemplate,
        recordId: rec.id,
        recordRef: rec.artifactRef,
        moduleKey: 'suite_komrisk',
        documentVersion: rec.softwareVersion,
        meaning: 'APPROVED',
        documentSnapshot: { id: rec.id, stage: rec.stage, title: rec.title, summary: rec.summary },
        reasonForChange: String(req.body?.reason || 'Validation artifact formal QA approval'),
      });
      rec.status = 'APPROVED';
      rec.approvedByUserId = actor.id;
      rec.approvedByName = actor.name;
      rec.approvedAt = proof.signedAt;
      rec.signatureId = proof.signatureId;
      rec.updatedAt = proof.signedAt;
      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'CSV / Validation',
        action: 'APPROVE',
        recordRef: rec.artifactRef,
        oldValue: 'DRAFT',
        newValue: `APPROVED:${proof.signatureId}`,
        reasonForChange: `Approved with e-signature ${proof.signatureId}`,
      });
      saveErpStore(db);
      res.json({ ok: true, record: rec, signatureProof: proof });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  // Data Privacy & Information Governance
  router.get('/grc/privacy', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const state = ensureGlobalComplianceState(getErpStoreSync());
      res.json({
        ok: true,
        assets: state.privacyAssets.filter((a) => a.organisation_id === orgId),
        requests: state.privacyRequests.filter((r) => r.organisation_id === orgId),
        breaches: state.privacyBreaches.filter((b) => b.organisation_id === orgId),
      });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/privacy/assets', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canManageGrc(actor)) throw new ComplianceGuardError(403, 'FORBIDDEN', 'Authorised role required.');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const asset: PrivacyDataAsset = {
        id: generateGrcId('grcpa'),
        organisation_id: orgId,
        assetName: String(body.assetName || '').trim().slice(0, 120),
        moduleKey: String(body.moduleKey || 'hcm') as ModuleKey,
        dataCategory: String(body.dataCategory || 'EMPLOYEE_PII') as DataCategoryKey,
        classification: String(body.classification || 'RESTRICTED_PII') as PrivacyDataAsset['classification'],
        lawfulBasis: String(body.lawfulBasis || 'Contract / Legal Obligation').slice(0, 160),
        purpose: String(body.purpose || '').slice(0, 240),
        retentionDays: Math.max(1, Number(body.retentionDays) || 2920),
        crossBorderTransfer: Boolean(body.crossBorderTransfer),
        transferMechanism: body.transferMechanism ? String(body.transferMechanism).slice(0, 120) : undefined,
        encryptionAtRest: body.encryptionAtRest !== false,
        encryptionInTransit: body.encryptionInTransit !== false,
        consentRequired: Boolean(body.consentRequired),
        dpiaStatus: String(body.dpiaStatus || 'NOT_REQUIRED') as PrivacyDataAsset['dpiaStatus'],
        ownerName: String(body.ownerName || actor.name).slice(0, 120),
        updatedAt: new Date().toISOString(),
      };
      if (!asset.assetName) throw new ComplianceGuardError(400, 'MISSING_NAME', 'Asset name is required.');
      const db = getErpStoreSync();
      ensureGlobalComplianceState(db).privacyAssets.unshift(asset);
      saveErpStore(db);
      res.status(201).json({ ok: true, asset });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/privacy/requests', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const now = new Date().toISOString();
      const dsr: PrivacySubjectRequest = {
        id: generateGrcId('grcdsr'),
        organisation_id: orgId,
        requestType: String(body.requestType || 'ACCESS') as PrivacySubjectRequest['requestType'],
        framework: String(body.framework || 'DPDP_2023') as PrivacySubjectRequest['framework'],
        subjectRef: String(body.subjectRef || '').trim().slice(0, 100),
        summary: String(body.summary || '').trim().slice(0, 400),
        status: 'OPEN',
        dueDate: String(body.dueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)),
        createdAt: now,
        updatedAt: now,
      };
      if (!dsr.subjectRef) throw new ComplianceGuardError(400, 'MISSING_SUBJECT', 'Subject reference is required.');
      const db = getErpStoreSync();
      ensureGlobalComplianceState(db).privacyRequests.unshift(dsr);
      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'Data Privacy',
        action: 'CREATE',
        recordRef: dsr.id,
        oldValue: '',
        newValue: `${dsr.framework}:${dsr.requestType}:OPEN`,
        reasonForChange: `${dsr.framework} ${dsr.requestType} request opened`,
      });
      saveErpStore(db);
      res.status(201).json({ ok: true, request: dsr });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/privacy/breaches', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const breach: PrivacyBreachRecord = {
        id: generateGrcId('grcbr'),
        organisation_id: orgId,
        incidentRef: String(body.incidentRef || `BR-${Date.now().toString(36).toUpperCase()}`).slice(0, 60),
        title: String(body.title || '').trim().slice(0, 160),
        severity: String(body.severity || 'HIGH') as PrivacyBreachRecord['severity'],
        dataCategoriesAffected: Array.isArray(body.dataCategoriesAffected) ? body.dataCategoriesAffected as DataCategoryKey[] : ['EMPLOYEE_PII'],
        estimatedIndividualsAffected: Math.max(0, Number(body.estimatedIndividualsAffected) || 0),
        detectedAt: String(body.detectedAt || new Date().toISOString()),
        regulatorNotificationRequired: Boolean(body.regulatorNotificationRequired),
        containmentSummary: String(body.containmentSummary || '').slice(0, 600),
        status: 'DETECTED',
        reportedBy: actor.name,
        updatedAt: new Date().toISOString(),
      };
      if (!breach.title) throw new ComplianceGuardError(400, 'MISSING_TITLE', 'Incident title is required.');
      const db = getErpStoreSync();
      ensureGlobalComplianceState(db).privacyBreaches.unshift(breach);
      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'Data Privacy',
        action: 'CREATE',
        recordRef: breach.incidentRef,
        oldValue: '',
        newValue: `${breach.severity}:DETECTED`,
        reasonForChange: `Reported ${breach.severity} privacy breach`,
      });
      saveErpStore(db);
      res.status(201).json({ ok: true, breach });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  // Internal Audits & CAPA Management
  router.get('/grc/audits', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const state = ensureGlobalComplianceState(getErpStoreSync());
      res.json({
        ok: true,
        plans: state.auditPlans.filter((p) => p.organisation_id === orgId),
        findings: state.auditFindings.filter((f) => f.organisation_id === orgId),
      });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/audits', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canManageGrc(actor)) throw new ComplianceGuardError(403, 'FORBIDDEN', 'Authorised role required.');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const now = new Date().toISOString();
      const plan: ComplianceAuditPlan = {
        id: generateGrcId('grcaud'),
        organisation_id: orgId,
        auditRef: String(body.auditRef || `AUD-${Date.now().toString(36).toUpperCase()}`).slice(0, 60),
        title: String(body.title || '').trim().slice(0, 160),
        auditType: String(body.auditType || 'INTERNAL') as ComplianceAuditPlan['auditType'],
        scopeRegulationIds: Array.isArray(body.scopeRegulationIds) ? body.scopeRegulationIds.map(String) : [],
        leadAuditorUserId: actor.id,
        leadAuditorName: String(body.leadAuditorName || actor.name).slice(0, 120),
        scheduledDate: String(body.scheduledDate || now.slice(0, 10)),
        status: 'PLANNED',
        summary: body.summary ? String(body.summary).slice(0, 600) : undefined,
        createdAt: now,
        updatedAt: now,
      };
      if (!plan.title) throw new ComplianceGuardError(400, 'MISSING_TITLE', 'Audit title is required.');
      const db = getErpStoreSync();
      ensureGlobalComplianceState(db).auditPlans.unshift(plan);
      saveErpStore(db);
      res.status(201).json({ ok: true, plan });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/audits/findings', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canManageGrc(actor)) throw new ComplianceGuardError(403, 'FORBIDDEN', 'Authorised role required.');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const now = new Date().toISOString();
      const finding: ComplianceAuditFinding = {
        id: generateGrcId('grcfnd'),
        organisation_id: orgId,
        auditId: String(body.auditId || 'GENERAL'),
        findingRef: String(body.findingRef || `FND-${Date.now().toString(36).toUpperCase()}`).slice(0, 60),
        regulationId: String(body.regulationId || 'ISO_IEC_27001'),
        controlId: body.controlId ? String(body.controlId) : undefined,
        severity: String(body.severity || 'MAJOR') as ComplianceAuditFinding['severity'],
        title: String(body.title || '').trim().slice(0, 160),
        description: String(body.description || '').slice(0, 1000),
        rootCause: body.rootCause ? String(body.rootCause).slice(0, 500) : undefined,
        correctiveAction: body.correctiveAction ? String(body.correctiveAction).slice(0, 600) : undefined,
        preventiveAction: body.preventiveAction ? String(body.preventiveAction).slice(0, 600) : undefined,
        ownerName: String(body.ownerName || actor.name).slice(0, 120),
        dueDate: String(body.dueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)),
        status: 'OPEN',
        createdByUserId: actor.id,
        createdAt: now,
        updatedAt: now,
      };
      if (!finding.title) throw new ComplianceGuardError(400, 'MISSING_TITLE', 'Finding title is required.');
      const db = getErpStoreSync();
      ensureGlobalComplianceState(db).auditFindings.unshift(finding);
      saveErpStore(db);
      res.status(201).json({ ok: true, finding });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/audits/findings/:id/close', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canApproveOrCloseGrc(actor)) {
        throw new ComplianceGuardError(403, 'FORBIDDEN', 'QA Head, Auditor, or Admin required to close audit findings.');
      }
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const db = getErpStoreSync();
      const finding = ensureGlobalComplianceState(db).auditFindings.find(
        (f) => f.id === req.params.id && f.organisation_id === orgId
      );
      if (!finding) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Finding not found.' });
        return;
      }
      if (finding.createdByUserId === actor.id && !isSuperSuperAdmin(actor)) {
        throw new ComplianceGuardError(403, 'MAKER_CHECKER_VIOLATION', 'Finding closure must be verified by a different user than the creator.');
      }
      const effectivenessCheck = String(req.body?.effectivenessCheck || '').trim();
      if (!effectivenessCheck) {
        throw new ComplianceGuardError(400, 'EFFECTIVENESS_REQUIRED', 'Document CAPA effectiveness verification before closing.');
      }
      const proof = createFormalSignatureProof({
        organisationId: orgId,
        userId: actor.id,
        userName: actor.name,
        userRole: actor.roleTemplate,
        recordId: finding.id,
        recordRef: finding.findingRef,
        moduleKey: 'suite_komrisk',
        documentVersion: '1.0',
        meaning: 'APPROVED',
        documentSnapshot: { id: finding.id, findingRef: finding.findingRef, effectivenessCheck },
        reasonForChange: effectivenessCheck,
      });
      finding.effectivenessCheck = effectivenessCheck;
      finding.status = 'CLOSED';
      finding.closedByUserId = actor.id;
      finding.closedByName = actor.name;
      finding.closedAt = proof.signedAt;
      finding.signatureId = proof.signatureId;
      finding.updatedAt = proof.signedAt;
      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'Compliance Audits',
        action: 'APPROVE',
        recordRef: finding.findingRef,
        oldValue: 'OPEN',
        newValue: `CLOSED:${proof.signatureId}`,
        reasonForChange: `Closed with e-signature ${proof.signatureId}`,
      });
      saveErpStore(db);
      res.json({ ok: true, finding, signatureProof: proof });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  // Regulatory Change Monitoring (human-review gated — NEVER auto-mutates business logic)
  router.get('/grc/changes', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const changes = ensureGlobalComplianceState(getErpStoreSync()).regulatoryChanges.filter(
        (c) => c.organisation_id === orgId
      );
      res.json({ ok: true, changes });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/changes', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canManageGrc(actor)) throw new ComplianceGuardError(403, 'FORBIDDEN', 'Authorised role required.');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const now = new Date().toISOString();
      const change: RegulatoryChangeRecord = {
        id: generateGrcId('grcchg'),
        organisation_id: orgId,
        regulationId: String(body.regulationId || 'ISO_IEC_27001'),
        changeRef: String(body.changeRef || `REGCHG-${Date.now().toString(36).toUpperCase()}`).slice(0, 60),
        title: String(body.title || '').trim().slice(0, 180),
        authority: String(body.authority || '').slice(0, 120),
        sourceUrl: safeUrlOrDefault(String(body.sourceUrl || '')),
        changeType: String(body.changeType || 'AMENDMENT') as RegulatoryChangeRecord['changeType'],
        effectiveDate: String(body.effectiveDate || now.slice(0, 10)),
        impactSummary: String(body.impactSummary || '').slice(0, 800),
        affectedModules: Array.isArray(body.affectedModules) ? body.affectedModules as ModuleKey[] : [],
        status: 'DETECTED',
        humanReviewRequired: true,
        assignedOwner: body.assignedOwner ? String(body.assignedOwner).slice(0, 120) : actor.name,
        createdAt: now,
        updatedAt: now,
      };
      if (!change.title) throw new ComplianceGuardError(400, 'MISSING_TITLE', 'Change title is required.');
      const db = getErpStoreSync();
      ensureGlobalComplianceState(db).regulatoryChanges.unshift(change);
      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'Regulatory Change',
        action: 'CREATE',
        recordRef: change.changeRef,
        oldValue: '',
        newValue: 'DETECTED:HUMAN_REVIEW_REQUIRED',
        reasonForChange: `Logged regulatory change requiring human impact review: ${change.title}`,
      });
      saveErpStore(db);
      res.status(201).json({ ok: true, change });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/changes/:id/approve', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canApproveOrCloseGrc(actor)) {
        throw new ComplianceGuardError(403, 'FORBIDDEN', 'Human approval by Admin/QA Head/Auditor is required.');
      }
      const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
      const db = getErpStoreSync();
      const chg = ensureGlobalComplianceState(db).regulatoryChanges.find(
        (c) => c.id === req.params.id && c.organisation_id === orgId
      );
      if (!chg) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Regulatory change not found.' });
        return;
      }
      chg.status = 'APPROVED_CLOSED';
      chg.sopUpdateRef = req.body?.sopUpdateRef ? String(req.body.sopUpdateRef).slice(0, 100) : chg.sopUpdateRef;
      chg.validationUpdateRef = req.body?.validationUpdateRef ? String(req.body.validationUpdateRef).slice(0, 100) : chg.validationUpdateRef;
      chg.approvedByUserId = actor.id;
      chg.approvedByName = actor.name;
      chg.approvedAt = new Date().toISOString();
      chg.updatedAt = chg.approvedAt;
      db.auditLogs = appendServerAudit(db, actor, orgId, {
        module: 'Regulatory Change',
        action: 'APPROVE',
        recordRef: chg.changeRef,
        oldValue: 'DETECTED',
        newValue: 'APPROVED_CLOSED',
        reasonForChange: 'Human review and approval completed',
      });
      saveErpStore(db);
      res.json({ ok: true, change: chg });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  // Third-Party Integrations & OT/SCADA Security Assets
  router.get('/grc/third-party-ot', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const state = ensureGlobalComplianceState(getErpStoreSync());
      res.json({
        ok: true,
        thirdParties: state.thirdPartyAssessments.filter((t) => t.organisation_id === orgId),
        otAssets: state.otAssets.filter((a) => a.organisation_id === orgId),
      });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/third-party', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canManageGrc(actor)) throw new ComplianceGuardError(403, 'FORBIDDEN', 'Authorised role required.');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const item: ThirdPartyComplianceRecord = {
        id: generateGrcId('grctp'),
        organisation_id: orgId,
        vendorName: String(body.vendorName || '').trim().slice(0, 140),
        serviceCategory: String(body.serviceCategory || 'CLOUD') as ThirdPartyComplianceRecord['serviceCategory'],
        dataShared: String(body.dataShared || '').slice(0, 300),
        dpaSigned: Boolean(body.dpaSigned),
        riskTier: String(body.riskTier || 'MEDIUM') as ThirdPartyComplianceRecord['riskTier'],
        claimedCertifications: String(body.claimedCertifications || '').slice(0, 200),
        // Never auto-mark a connected third-party as compliant
        independentVerificationStatus: 'PENDING_VERIFICATION',
        encryptionStandard: String(body.encryptionStandard || 'TLS 1.2+').slice(0, 120),
        incidentSla: String(body.incidentSla || 'Not verified').slice(0, 120),
        notes: body.notes ? String(body.notes).slice(0, 400) : undefined,
        updatedAt: new Date().toISOString(),
      };
      if (!item.vendorName) throw new ComplianceGuardError(400, 'MISSING_VENDOR', 'Vendor name is required.');
      const db = getErpStoreSync();
      ensureGlobalComplianceState(db).thirdPartyAssessments.unshift(item);
      saveErpStore(db);
      res.status(201).json({ ok: true, thirdParty: item });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/ot-assets', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canManageGrc(actor)) throw new ComplianceGuardError(403, 'FORBIDDEN', 'Authorised role required.');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const exposed = Boolean(body.publicInternetExposed);
      const isolated = Boolean(body.isolatedFromCorporateErp !== false);
      const asset: OtScadaSecurityAsset = {
        id: generateGrcId('grcot'),
        organisation_id: orgId,
        assetCode: String(body.assetCode || `OT-${Date.now().toString(36).toUpperCase()}`).slice(0, 60),
        assetName: String(body.assetName || '').trim().slice(0, 140),
        assetType: String(body.assetType || 'PLC') as OtScadaSecurityAsset['assetType'],
        plantZone: String(body.plantZone || '').slice(0, 100),
        networkSegment: String(body.networkSegment || 'OT-VLAN').slice(0, 100),
        publicInternetExposed: exposed,
        isolatedFromCorporateErp: isolated,
        firmwareVersion: String(body.firmwareVersion || '').slice(0, 80),
        backupVerified: Boolean(body.backupVerified),
        standardRef: 'IEC 62443',
        riskStatus: exposed ? 'CRITICAL_EXPOSURE' : !isolated ? 'REVIEW_REQUIRED' : 'CONTROLLED',
        updatedAt: new Date().toISOString(),
      };
      if (!asset.assetName) throw new ComplianceGuardError(400, 'MISSING_NAME', 'Asset name is required.');
      const db = getErpStoreSync();
      ensureGlobalComplianceState(db).otAssets.unshift(asset);
      saveErpStore(db);
      res.status(201).json({ ok: true, asset });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  // Test Evidence Repository (never marks pass without recorded execution)
  router.get('/grc/tests', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
      const tests = ensureGlobalComplianceState(getErpStoreSync()).testEvidence.filter(
        (t) => t.organisation_id === orgId
      );
      res.json({ ok: true, tests });
    } catch (err) {
      handleGrcError(res, err);
    }
  });

  router.post('/grc/tests', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const actor = req.authUser!;
      if (!canManageGrc(actor)) throw new ComplianceGuardError(403, 'FORBIDDEN', 'Authorised role required.');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orgId = resolveEffectiveOrg(actor, String(body.orgId || ''));
      const test: ComplianceTestEvidence = {
        id: generateGrcId('grctst'),
        organisation_id: orgId,
        testId: String(body.testId || `TC-${Date.now().toString(36).toUpperCase()}`).slice(0, 60),
        requirementId: String(body.requirementId || '').trim().slice(0, 80),
        regulationId: String(body.regulationId || 'ISO_IEC_27001'),
        description: String(body.description || '').trim().slice(0, 400),
        environment: String(body.environment || 'Staging / Verification').slice(0, 100),
        testDataRef: String(body.testDataRef || 'Synthetic test fixture').slice(0, 160),
        expectedResult: String(body.expectedResult || '').slice(0, 300),
        actualResult: String(body.actualResult || '').slice(0, 300),
        status: String(body.status || 'NOT_EXECUTED').toUpperCase() as ComplianceTestEvidence['status'],
        executedAt: new Date().toISOString(),
        testerUserId: actor.id,
        testerName: actor.name,
        defectRef: body.defectRef ? String(body.defectRef).slice(0, 80) : undefined,
      };
      if (!test.description || !test.requirementId) {
        throw new ComplianceGuardError(400, 'MISSING_FIELDS', 'requirementId and description are required.');
      }
      if (test.status === 'PASS' && !test.actualResult) {
        throw new ComplianceGuardError(400, 'ACTUAL_RESULT_REQUIRED', 'Record the actual observed execution result before marking PASS.');
      }
      const db = getErpStoreSync();
      ensureGlobalComplianceState(db).testEvidence.unshift(test);
      saveErpStore(db);
      res.status(201).json({ ok: true, test });
    } catch (err) {
      handleGrcError(res, err);
    }
  });
}
