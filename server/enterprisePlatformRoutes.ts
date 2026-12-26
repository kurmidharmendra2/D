import crypto from 'node:crypto';
import type { NextFunction, Request, Response, Router } from 'express';
import {
  BULK_MASTER_CATALOG,
  INTEGRATION_CATALOG,
  INTEGRATION_GROUPS,
  buildDefaultGrnChecklistItems,
  evaluateGrnChecklist,
  validateEwayBillFields,
  type BulkMasterImportLog,
  type EwayBillLineItem,
  type EwayBillRecord,
  type GrnChecklistItem,
  type GrnChecklistRecord,
  type IntegrationAuditLog,
  type IntegrationCatalogEntry,
  type IntegrationGroupId,
  type IntegrationServiceConfig,
  type IntegrationStatus,
  type ScadaProtocol,
  type ScadaReadingEntry,
  type ScadaZoneConfig,
} from '../src/config/enterprisePlatform.config.ts';
import type { ESignDecision, ESignRecord } from '../src/config/esign.config.ts';
import { createFormalSignatureProof, type SignatureMeaning } from './esignService.ts';
import {
  DEFAULT_WORKFLOW_POLICIES,
  type WorkflowPolicyRule,
} from '../src/config/enterpriseIntelligence.config.ts';
import {
  SUITE_MODULE_MAP,
  isSuiteModuleKey,
} from '../src/config/enterpriseSuite.config.ts';
import { assertMakerCheckerSeparation } from '../src/config/rbac.config.ts';
import {
  validateGstinFormat,
} from '../src/config/complianceStandards.config.ts';
import type {
  ErpDatabaseState,
  ErpUser,
  ModuleKey,
  SuiteRecord,
} from '../src/types/erp.ts';
import { round2 } from '../src/utils/precisionCalc.ts';
import { loadAndValidateEnv } from './envConfig.ts';
import {
  appendServerAudit,
  checkUserPrivilege,
  getErpStoreSync,
  getStoreBackupMeta,
  isSuperSuperAdmin,
  saveErpStore,
  verifySecret,
} from './erpStore.ts';

interface AuthedRequest extends Request {
  authUser?: ErpUser;
  isGuestSession?: boolean;
  guestIndustry?: string;
}

export interface EnterprisePlatformRouteDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  loadSuiteContext: (req: AuthedRequest) => {
    db: ErpDatabaseState;
    save: (nextDb: ErpDatabaseState) => void;
  };
  resolveEffectiveOrg: (actor: ErpUser, requestedOrgId?: string) => string;
}

// ---------------- AES-256-GCM Secret Vault (Server-Side Only) ----------------
function getVaultKey(): Buffer {
  const secret = loadAndValidateEnv().sessionSecret;
  return crypto.createHash('sha256').update(`dharmendra-vault:${secret}`).digest();
}

function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getVaultKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function sanitizeIntegrationForClient(cfg: IntegrationServiceConfig): IntegrationServiceConfig {
  const { encryptedSecret, ...rest } = cfg;
  return {
    ...rest,
    hasSecret: Boolean(encryptedSecret),
  };
}

// ---------------- Strict SSRF Guard for Outbound Probes ----------------
function validateProbeUrl(rawUrl: string): { ok: boolean; url?: URL; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: false, error: 'Endpoint URL is required.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid endpoint URL format.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// endpoints are permitted.' };
  }
  const host = parsed.hostname.toLowerCase();
  const blockedHosts = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0', 'metadata.google.internal']);
  if (blockedHosts.has(host) || host.endsWith('.internal')) {
    return { ok: false, error: 'Loopback and internal metadata hosts are blocked for security.' };
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return { ok: false, error: 'Private and link-local IP ranges are blocked from outbound probe requests.' };
    }
  }
  return { ok: true, url: parsed };
}

async function runHttpProbe(
  endpointUrl: string,
  timeoutMs = 5000
): Promise<{ status: IntegrationStatus; message: string }> {
  const check = validateProbeUrl(endpointUrl);
  if (!check.ok || !check.url) {
    return { status: 'ERROR', message: check.error || 'Blocked URL.' };
  }
  const clampedTimeout = Math.max(1500, Math.min(12000, Number(timeoutMs) || 5000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), clampedTimeout);
  try {
    const resp = await fetch(check.url.toString(), {
      method: 'HEAD',
      signal: controller.signal,
      redirect: 'manual',
    });
    clearTimeout(timer);
    if (resp.ok) {
      return { status: 'CONNECTED', message: `Server verified HTTP ${resp.status} OK.` };
    }
    if (resp.status === 401 || resp.status === 403) {
      return {
        status: 'ERROR',
        message: `Endpoint reachable (HTTP ${resp.status}), but authentication credentials were rejected.`,
      };
    }
    if (resp.status >= 300 && resp.status < 400) {
      return {
        status: 'PENDING_VERIFICATION',
        message: `Endpoint responded with redirect (HTTP ${resp.status}). Verify final health URL.`,
      };
    }
    return { status: 'ERROR', message: `Endpoint returned HTTP ${resp.status}.` };
  } catch (err) {
    clearTimeout(timer);
    const msg = err instanceof Error ? err.message : 'Connection failed.';
    return {
      status: 'DISCONNECTED',
      message: msg.includes('abort') ? `Timed out after ${clampedTimeout}ms.` : `Unreachable: ${msg}`,
    };
  }
}

export function mountEnterprisePlatformRoutes(
  router: Router,
  deps: EnterprisePlatformRouteDeps
): void {
  const { requireAuth, loadSuiteContext, resolveEffectiveOrg } = deps;

  // ===========================================================================
  // 1. E-WAY BILL PROFESSIONAL PRINTING & HISTORY
  // ===========================================================================
  router.get('/erp/eway-bills', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!checkUserPrivilege(actor, 'fi', 'view') && !checkUserPrivilege(actor, 'sd', 'view') && !checkUserPrivilege(actor, 'gate', 'view')) {
      res.status(403).json({ ok: false, error: 'E-Way Bill access requires FI, SD, or Gate View privilege.' });
      return;
    }
    const { db } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.query?.orgId || ''));
    const bills = (db.ewayBills ?? []).filter((b) => b.organisation_id === orgId);
    res.json({ ok: true, ewayBills: bills });
  });

  router.post('/erp/eway-bills', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!checkUserPrivilege(actor, 'fi', 'add') && !checkUserPrivilege(actor, 'sd', 'add')) {
      res.status(403).json({ ok: false, error: 'Creating E-Way Bill records requires FI or SD Add privilege.' });
      return;
    }
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
    const raw = req.body ?? {};
    const items: EwayBillLineItem[] = Array.isArray(raw.items)
      ? raw.items.map((it: Record<string, unknown>) => ({
          description: String(it.description || '').trim(),
          hsnCode: String(it.hsnCode || '').trim(),
          qty: Number(it.qty) || 0,
          uom: String(it.uom || 'NOS').trim(),
          taxableValue: round2(Number(it.taxableValue) || 0),
          cgstPct: Number(it.cgstPct) || 0,
          sgstPct: Number(it.sgstPct) || 0,
          igstPct: Number(it.igstPct) || 0,
        }))
      : [];

    const draft: Partial<EwayBillRecord> = {
      documentNumber: String(raw.documentNumber || '').trim(),
      documentDate: String(raw.documentDate || '').trim(),
      fromName: String(raw.fromName || '').trim(),
      fromGstin: String(raw.fromGstin || '').trim().toUpperCase(),
      toName: String(raw.toName || '').trim(),
      toGstin: String(raw.toGstin || '').trim().toUpperCase(),
      transportMode: (['ROAD', 'RAIL', 'AIR', 'SHIP'].includes(raw.transportMode) ? raw.transportMode : 'ROAD') as EwayBillRecord['transportMode'],
      vehicleNumber: String(raw.vehicleNumber || '').trim().toUpperCase(),
      distanceKm: Number(raw.distanceKm) || 0,
      items,
    };

    const errors = validateEwayBillFields(draft);
    if (errors.length > 0) {
      res.status(400).json({ ok: false, error: errors[0], errors });
      return;
    }

    // NEVER fabricate an E-Way Bill number! Only store user-provided verified portal number or blank draft.
    const suppliedEwbNo = String(raw.ewayBillNo || '').trim().replace(/\s+/g, '');
    const isVerified = /^\d{12}$/.test(suppliedEwbNo) && Boolean(raw.portalVerifiedConfirmed);
    if (suppliedEwbNo) {
      const dup = (db.ewayBills ?? []).find(
        (b) => b.organisation_id === orgId && b.ewayBillNo === suppliedEwbNo
      );
      if (dup) {
        res.status(409).json({ ok: false, error: `Duplicate E-Way Bill number ${suppliedEwbNo} already exists for this organisation.` });
        return;
      }
    }

    const totalTaxable = round2(items.reduce((s, it) => s + it.taxableValue, 0));
    const totalGst = round2(
      items.reduce(
        (s, it) => s + it.taxableValue * ((it.cgstPct + it.sgstPct + it.igstPct) / 100),
        0
      )
    );
    const nowIso = new Date().toISOString();
    const record: EwayBillRecord = {
      id: `ewb-${crypto.randomUUID().slice(0, 8)}`,
      organisation_id: orgId,
      ewayBillNo: suppliedEwbNo,
      verificationStatus: isVerified ? 'PORTAL_VERIFIED' : 'UNVERIFIED_DRAFT',
      lifecycleStatus: isVerified ? 'ACTIVE' : 'GENERATED',
      generatedDate: String(raw.generatedDate || nowIso.slice(0, 10)),
      validityDate: String(raw.validityDate || ''),
      documentType: (['TAX_INVOICE', 'DELIVERY_CHALLAN', 'BILL_OF_SUPPLY', 'JOB_WORK'].includes(raw.documentType) ? raw.documentType : 'TAX_INVOICE') as EwayBillRecord['documentType'],
      documentNumber: draft.documentNumber!,
      documentDate: draft.documentDate!,
      transactionType: (['REGULAR', 'BILL_TO_SHIP_TO', 'BILL_FROM_DISPATCH_FROM', 'COMBINATION'].includes(raw.transactionType) ? raw.transactionType : 'REGULAR') as EwayBillRecord['transactionType'],
      supplyType: raw.supplyType === 'INWARD' ? 'INWARD' : 'OUTWARD',
      subSupplyType: String(raw.subSupplyType || 'Supply').trim(),
      fromName: draft.fromName!,
      fromGstin: draft.fromGstin!,
      fromAddress: String(raw.fromAddress || '').trim(),
      fromState: String(raw.fromState || '').trim(),
      fromPincode: String(raw.fromPincode || '').trim(),
      toName: draft.toName!,
      toGstin: draft.toGstin!,
      toAddress: String(raw.toAddress || '').trim(),
      toState: String(raw.toState || '').trim(),
      toPincode: String(raw.toPincode || '').trim(),
      transporterName: String(raw.transporterName || '').trim(),
      transporterId: String(raw.transporterId || '').trim().toUpperCase(),
      transportMode: draft.transportMode!,
      vehicleNumber: draft.vehicleNumber!,
      distanceKm: draft.distanceKm!,
      transportDocNo: String(raw.transportDocNo || '').trim(),
      transportDocDate: String(raw.transportDocDate || draft.documentDate!).trim(),
      items,
      totalTaxableValue: totalTaxable,
      totalGstAmount: totalGst,
      totalInvoiceValue: round2(totalTaxable + totalGst),
      qrPayload: suppliedEwbNo
        ? `EWB:${suppliedEwbNo}|GSTIN:${draft.fromGstin}|DOC:${draft.documentNumber}|VAL:${round2(totalTaxable + totalGst)}`
        : `DRAFT|GSTIN:${draft.fromGstin}|DOC:${draft.documentNumber}|VAL:${round2(totalTaxable + totalGst)}`,
      linkedTaxRef: String(raw.linkedTaxRef || '').trim() || undefined,
      createdByUserId: actor.id,
      createdByName: actor.name,
      createdAt: nowIso,
      printHistory: [],
    };

    const nextDb: ErpDatabaseState = {
      ...db,
      ewayBills: [record, ...(db.ewayBills ?? [])],
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, orgId, {
      module: 'E-Way Bill',
      action: 'CREATE',
      recordRef: record.ewayBillNo || record.documentNumber,
      oldValue: '',
      newValue: `${record.verificationStatus} | INR ${record.totalInvoiceValue}`,
    });
    save(nextDb);
    res.json({ ok: true, ewayBill: record });
  });

  router.post('/erp/eway-bills/:id/print-log', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
    const target = (db.ewayBills ?? []).find((b) => b.id === req.params.id && b.organisation_id === orgId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'E-Way Bill record not found.' });
      return;
    }
    const mode = (['PRINT', 'PDF_DOWNLOAD', 'BATCH_PRINT'].includes(req.body?.mode) ? req.body.mode : 'PRINT') as 'PRINT' | 'PDF_DOWNLOAD' | 'BATCH_PRINT';
    const entry = {
      printedAt: new Date().toISOString(),
      printedByUserId: actor.id,
      printedByName: actor.name,
      mode,
    };
    const updated: EwayBillRecord = {
      ...target,
      printHistory: [entry, ...(target.printHistory ?? [])],
    };
    const nextDb: ErpDatabaseState = {
      ...db,
      ewayBills: (db.ewayBills ?? []).map((b) => (b.id === target.id ? updated : b)),
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, orgId, {
      module: 'E-Way Bill',
      action: 'UPDATE',
      recordRef: target.ewayBillNo || target.documentNumber,
      oldValue: `${target.printHistory.length} print(s)`,
      newValue: `${mode} logged by ${actor.name}`,
    });
    save(nextDb);
    res.json({ ok: true, ewayBill: updated });
  });

  // ===========================================================================
  // 2. MANDATORY GRN PREPARATION CHECKLIST (SECTIONS A-E)
  // ===========================================================================
  router.get('/erp/grn-checklists', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!checkUserPrivilege(actor, 'wm', 'view')) {
      res.status(403).json({ ok: false, error: 'GRN Checklist requires Warehouse View privilege.' });
      return;
    }
    const { db } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.query?.orgId || ''));
    const list = (db.grnChecklists ?? []).filter((c) => c.organisation_id === orgId);
    res.json({ ok: true, checklists: list });
  });

  router.post('/erp/grn-checklists', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!checkUserPrivilege(actor, 'wm', 'add')) {
      res.status(403).json({ ok: false, error: 'Creating GRN Checklist requires Warehouse Add privilege.' });
      return;
    }
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
    const raw = req.body ?? {};
    const category = (['RM', 'PM', 'FG', 'AUTO_COMPONENT', 'CONSUMABLE'].includes(raw.materialCategory)
      ? raw.materialCategory
      : 'RM') as GrnChecklistRecord['materialCategory'];
    const items: GrnChecklistItem[] = Array.isArray(raw.items) && raw.items.length > 0
      ? raw.items.map((it: Partial<GrnChecklistItem>) => ({
          id: String(it.id || ''),
          section: (['A', 'B', 'C', 'D', 'E'].includes(String(it.section)) ? it.section : 'A') as GrnChecklistItem['section'],
          sectionTitle: String(it.sectionTitle || ''),
          label: String(it.label || ''),
          mandatory: Boolean(it.mandatory),
          answer: (['YES', 'NO', 'NA', ''].includes(String(it.answer)) ? it.answer : '') as GrnChecklistItem['answer'],
          remarks: String(it.remarks || '').trim(),
        }))
      : buildDefaultGrnChecklistItems(category);

    const evalRes = evaluateGrnChecklist(items);
    const poNumber = String(raw.poNumber || '').trim();
    const securityInwardRef = String(raw.securityInwardRef || '').trim();
    const poId = String(raw.poId || '').trim();
    const materialCode = String(raw.materialCode || '').trim();
    if (!poNumber || !materialCode) {
      res.status(400).json({ ok: false, error: 'PO Number and Material Code are mandatory.' });
      return;
    }

    // Validate linked Purchase Order status if matched in DB (prevent closed/cancelled/draft processing)
    const matchedPo = (db.purchaseOrders ?? []).find(
      (p) => p.organisation_id === orgId && (p.id === poId || p.poNumber === poNumber)
    );
    if (matchedPo && !['APPROVED', 'GATE_NOTIFIED'].includes(matchedPo.status)) {
      res.status(400).json({
        ok: false,
        error: `PO ${matchedPo.poNumber} has status ${matchedPo.status}. GRN Pre-Checklist requires an APPROVED or GATE_NOTIFIED PO.`,
      });
      return;
    }

    const seq = String((db.grnChecklists ?? []).length + 1).padStart(3, '0');
    const record: GrnChecklistRecord = {
      id: `grnc-${crypto.randomUUID().slice(0, 8)}`,
      organisation_id: orgId,
      checklistNo: `GRNC-${new Date().getFullYear()}-${seq}`,
      materialCategory: category,
      securityInwardRef: securityInwardRef || undefined,
      poId: matchedPo?.id || poId || undefined,
      poNumber,
      vendorName: String(raw.vendorName || '').trim(),
      materialCode,
      materialName: String(raw.materialName || '').trim(),
      batchNumber: String(raw.batchNumber || '').trim(),
      vehicleNumber: String(raw.vehicleNumber || '').trim().toUpperCase(),
      challanNo: String(raw.challanNo || '').trim(),
      invoiceNo: String(raw.invoiceNo || '').trim(),
      receivedQty: Number(raw.receivedQty) || 0,
      uom: String(raw.uom || 'KG').trim(),
      grossWeight: raw.grossWeight ? Number(raw.grossWeight) : undefined,
      netWeight: raw.netWeight ? Number(raw.netWeight) : undefined,
      items,
      completionPct: evalRes.completionPct,
      mandatoryFailedCount: evalRes.mandatoryFailedCount,
      status: evalRes.isBlocked ? 'BLOCKED' : 'READY_FOR_GRN',
      attachmentNote: String(raw.attachmentNote || '').trim() || undefined,
      preparedByUserId: actor.id,
      preparedByName: actor.name,
      preparedAt: new Date().toISOString(),
      eSignatureText: `${actor.name} (${actor.roleTitle}) · ${new Date().toISOString()}`,
      printCount: 0,
    };

    const nextDb: ErpDatabaseState = {
      ...db,
      grnChecklists: [record, ...(db.grnChecklists ?? [])],
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, orgId, {
      module: 'GRN Checklist',
      action: 'CREATE',
      recordRef: record.checklistNo,
      oldValue: '',
      newValue: `${record.status} (${record.completionPct}% complete, ${record.mandatoryFailedCount} mandatory pending/failed)`,
    });
    save(nextDb);
    res.json({ ok: true, checklist: record });
  });

  router.post('/erp/grn-checklists/:id/approve-exception', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!checkUserPrivilege(actor, 'wm', 'approve') && !checkUserPrivilege(actor, 'qm', 'approve')) {
      res.status(403).json({ ok: false, error: 'Conditional exception approval requires WM or QA Approve privilege.' });
      return;
    }
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
    const target = (db.grnChecklists ?? []).find((c) => c.id === req.params.id && c.organisation_id === orgId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Checklist not found.' });
      return;
    }
    if (target.preparedByUserId === actor.id && !isSuperSuperAdmin(actor)) {
      res.status(403).json({ ok: false, error: 'Maker-Checker separation prevents self-approving an exception.' });
      return;
    }
    const reason = String(req.body?.reason || req.body?.comments || '').trim();
    if (reason.length < 5) {
      res.status(400).json({ ok: false, error: 'Provide a documented exception rationale (min 5 characters).' });
      return;
    }
    // Mandatory individual server-side password re-entry for E-Sign verification
    const password = String(req.body?.password || '');
    if (!actor.passwordHash || !password || !verifySecret(password, actor.passwordHash)) {
      res.status(401).json({ ok: false, error: 'Invalid account password. Individual password re-entry is required for GRN exception E-Sign.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const docHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ id: target.id, checklistNo: target.checklistNo, poNumber: target.poNumber, items: target.items, reason }))
      .digest('hex');
    const esign: ESignRecord = {
      id: `esig-${crypto.randomUUID().slice(0, 8)}`,
      organisation_id: orgId,
      moduleKey: 'grn_checklist',
      moduleLabel: 'GRN Pre-Checklist (A–E)',
      recordId: target.id,
      recordRef: target.checklistNo,
      stage: 'EXCEPTION_APPROVAL',
      decision: 'APPROVE',
      verificationMethod: 'PASSWORD_REENTRY',
      verificationStatus: 'VERIFIED',
      approverUserId: actor.id,
      approverName: actor.name,
      approverEmpCode: actor.linkedEmployeeCode || actor.id,
      approverRole: actor.roleTitle,
      comments: reason,
      documentVersion: 'v1.0',
      documentHashSha256: docHash,
      ipAddress: String(req.ip || req.socket?.remoteAddress || 'unknown'),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 180),
      signedAt: nowIso,
    };
    const updated: GrnChecklistRecord = {
      ...target,
      status: 'EXCEPTION_APPROVED',
      exceptionReason: reason,
      approvedByUserId: actor.id,
      approvedByName: actor.name,
      approvedAt: nowIso,
      eSignatureText: `${actor.name} (${actor.roleTitle}) · PWD-VERIFIED · ${docHash.slice(0, 12)}`,
    };
    const nextDb: ErpDatabaseState = {
      ...db,
      grnChecklists: (db.grnChecklists ?? []).map((c) => (c.id === target.id ? updated : c)),
      esignRecords: [esign, ...(db.esignRecords ?? [])].slice(0, 1000),
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, orgId, {
      module: 'GRN Checklist',
      action: 'APPROVE',
      recordRef: target.checklistNo,
      oldValue: target.status,
      newValue: `EXCEPTION_APPROVED (E-Sign ${esign.id}, SHA256:${docHash.slice(0, 10)}) — ${reason}`,
    });
    save(nextDb);
    res.json({ ok: true, checklist: updated, esign });
  });

  router.post('/erp/grn-checklists/:id/print-log', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
    const target = (db.grnChecklists ?? []).find((c) => c.id === req.params.id && c.organisation_id === orgId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Checklist not found.' });
      return;
    }
    const updated: GrnChecklistRecord = { ...target, printCount: (target.printCount ?? 0) + 1 };
    const nextDb: ErpDatabaseState = {
      ...db,
      grnChecklists: (db.grnChecklists ?? []).map((c) => (c.id === target.id ? updated : c)),
    };
    save(nextDb);
    res.json({ ok: true, checklist: updated });
  });

  // ===========================================================================
  // 3. CENTRALIZED BULK MASTER DATA IMPORT / EXPORT (20 MASTERS)
  // ===========================================================================
  router.get('/erp/bulk-masters/catalog', requireAuth, (_req: AuthedRequest, res) => {
    res.json({ ok: true, masters: BULK_MASTER_CATALOG });
  });

  router.get('/erp/bulk-masters/history', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const { db } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.query?.orgId || ''));
    const history = (db.bulkMasterHistory ?? []).filter((h) => h.organisation_id === orgId);
    res.json({ ok: true, history });
  });

  router.get('/erp/bulk-masters/:masterKey/export', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const def = BULK_MASTER_CATALOG.find((m) => m.key === req.params.masterKey);
    if (!def) {
      res.status(404).json({ ok: false, error: 'Unknown master module.' });
      return;
    }
    if (!checkUserPrivilege(actor, def.permissionModule as ModuleKey, 'view')) {
      res.status(403).json({ ok: false, error: `Export requires View privilege for ${def.label}.` });
      return;
    }
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.query?.orgId || ''));
    const scope = <T extends { organisation_id: string }>(arr?: T[]): T[] =>
      (arr ?? []).filter((r) => r.organisation_id === orgId);

    let rows: Record<string, unknown>[] = [];
    if (def.key === 'materials') rows = scope(db.stockBatches) as unknown as Record<string, unknown>[];
    else if (def.key === 'vendors' || def.key === 'suppliers') rows = scope(db.vendors) as unknown as Record<string, unknown>[];
    else if (def.key === 'customers') rows = scope(db.customers) as unknown as Record<string, unknown>[];
    else if (def.key === 'employees') rows = scope(db.employees) as unknown as Record<string, unknown>[];
    else if (def.key === 'equipment' || def.key === 'machines' || def.key === 'instruments') {
      rows = scope(db.equipment) as unknown as Record<string, unknown>[];
    } else if (def.key === 'sops') rows = scope(db.sops) as unknown as Record<string, unknown>[];
    else if (def.key === 'products') rows = scope(db.boms) as unknown as Record<string, unknown>[];
    else if (def.key === 'cost_centers') rows = scope(db.costCenters) as unknown as Record<string, unknown>[];
    else if (def.key === 'users') {
      rows = scope(db.users)
        .filter((u) => !u.isSuperDeveloper)
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email || '',
          department: u.department,
          roleTitle: u.roleTitle,
          roleTemplate: u.roleTemplate,
          status: u.status,
        }));
    } else {
      rows = scope(db.suiteRecords)
        .filter((r) => !r.isDeleted && String(r.data.masterKey || '') === def.key)
        .map((r) => ({ recordCode: r.recordCode, title: r.title, department: r.department, version: r.version || '', status: r.status }));
    }

    const logEntry: BulkMasterImportLog = {
      id: `bmh-${crypto.randomUUID().slice(0, 8)}`,
      organisation_id: orgId,
      masterKey: def.key,
      masterLabel: def.label,
      mode: 'EXPORT',
      fileName: `${def.key}_${orgId}.xlsx`,
      totalRows: rows.length,
      importedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      actorUserId: actor.id,
      actorName: actor.name,
      timestamp: new Date().toISOString(),
    };
    const nextDb: ErpDatabaseState = {
      ...db,
      bulkMasterHistory: [logEntry, ...(db.bulkMasterHistory ?? [])].slice(0, 200),
    };
    save(nextDb);
    res.json({ ok: true, master: def, rows });
  });

  router.post('/erp/bulk-masters/:masterKey/import', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const def = BULK_MASTER_CATALOG.find((m) => m.key === req.params.masterKey);
    if (!def) {
      res.status(404).json({ ok: false, error: 'Unknown master module.' });
      return;
    }
    if (def.key === 'users') {
      res.status(403).json({ ok: false, error: 'User accounts must be provisioned via Admin RBAC onboarding.' });
      return;
    }
    if (!checkUserPrivilege(actor, def.permissionModule as ModuleKey, 'add')) {
      res.status(403).json({ ok: false, error: `Import requires Add privilege for ${def.label}.` });
      return;
    }
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
    const rawRows = Array.isArray(req.body?.rows) ? (req.body.rows as Record<string, unknown>[]) : [];
    const allowUpdate = Boolean(req.body?.allowUpdate);
    const fileName = String(req.body?.fileName || `${def.key}_import.xlsx`).slice(0, 120);

    if (rawRows.length === 0 || rawRows.length > 500) {
      res.status(400).json({ ok: false, error: 'Provide between 1 and 500 rows per batch import.' });
      return;
    }

    let importedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const errorSamples: string[] = [];

    const nextDb: ErpDatabaseState = { ...db };
    const seenKeys = new Set<string>();

    if (def.key === 'vendors' || def.key === 'suppliers') {
      const list = [...nextDb.vendors];
      rawRows.forEach((row, idx) => {
        const code = String(row.code || '').trim();
        const name = String(row.name || '').trim();
        const gstin = String(row.gstin || '').trim().toUpperCase();
        if (!code || !name) {
          failedCount += 1;
          errorSamples.push(`Row ${idx + 1}: missing code or name`);
          return;
        }
        if (gstin && !validateGstinFormat(gstin).valid) {
          failedCount += 1;
          errorSamples.push(`Row ${idx + 1}: invalid GSTIN (${gstin})`);
          return;
        }
        if (seenKeys.has(code)) {
          skippedCount += 1;
          return;
        }
        seenKeys.add(code);
        const existingIdx = list.findIndex((v) => v.organisation_id === orgId && v.code === code);
        const normalizeVendorCat = (raw: string): 'API / Raw Material' | 'Packaging Material' | 'Engineering' | 'Services' => {
          const val = raw.trim().toLowerCase();
          if (val.includes('pack')) return 'Packaging Material';
          if (val.includes('eng') || val.includes('auto') || val.includes('mach')) return 'Engineering';
          if (val.includes('serv')) return 'Services';
          return 'API / Raw Material';
        };
        if (existingIdx >= 0) {
          if (allowUpdate) {
            list[existingIdx] = {
              ...list[existingIdx],
              name,
              gstin: gstin || list[existingIdx].gstin,
              category: row.category ? normalizeVendorCat(String(row.category)) : list[existingIdx].category,
              paymentTerms: String(row.paymentTerms || list[existingIdx].paymentTerms),
            };
            updatedCount += 1;
          } else {
            skippedCount += 1;
          }
          return;
        }
        list.push({
          id: `vnd-imp-${crypto.randomUUID().slice(0, 8)}`,
          organisation_id: orgId,
          code,
          name,
          category: normalizeVendorCat(String(row.category || '')),
          gstin: gstin || '27AAACA0000A1Z5',
          email: String(row.email || ''),
          phone: String(row.phone || ''),
          rating: Number(row.rating) || 85,
          onTimePct: 90,
          qualityScorePct: 90,
          paymentTerms: String(row.paymentTerms || 'Net 30'),
          status: 'APPROVED',
        });
        importedCount += 1;
      });
      nextDb.vendors = list;
    } else if (def.key === 'customers') {
      const list = [...nextDb.customers];
      rawRows.forEach((row, idx) => {
        const code = String(row.code || '').trim();
        const name = String(row.name || '').trim();
        const gstin = String(row.gstin || '').trim().toUpperCase();
        if (!code || !name) {
          failedCount += 1;
          errorSamples.push(`Row ${idx + 1}: missing code or name`);
          return;
        }
        if (gstin && !validateGstinFormat(gstin).valid) {
          failedCount += 1;
          errorSamples.push(`Row ${idx + 1}: invalid GSTIN (${gstin})`);
          return;
        }
        if (seenKeys.has(code)) {
          skippedCount += 1;
          return;
        }
        seenKeys.add(code);
        const existingIdx = list.findIndex((c) => c.organisation_id === orgId && c.code === code);
        if (existingIdx >= 0) {
          if (allowUpdate) {
            list[existingIdx] = {
              ...list[existingIdx],
              name,
              city: String(row.city || list[existingIdx].city),
              creditLimit: Number(row.creditLimit) || list[existingIdx].creditLimit,
            };
            updatedCount += 1;
          } else {
            skippedCount += 1;
          }
          return;
        }
        list.push({
          id: `cus-imp-${crypto.randomUUID().slice(0, 8)}`,
          organisation_id: orgId,
          code,
          name,
          gstin: gstin || '27AAACC0000A1Z5',
          city: String(row.city || 'India'),
          email: String(row.email || ''),
          creditLimit: Number(row.creditLimit) || 100000,
          status: 'ACTIVE',
        });
        importedCount += 1;
      });
      nextDb.customers = list;
    } else if (def.key === 'materials') {
      const list = [...nextDb.stockBatches];
      rawRows.forEach((row, idx) => {
        const materialCode = String(row.materialCode || '').trim();
        const materialName = String(row.materialName || '').trim();
        const batchNumber = String(row.batchNumber || '').trim();
        const qty = Number(row.qty);
        if (!materialCode || !materialName || !batchNumber || !Number.isFinite(qty) || qty < 0) {
          failedCount += 1;
          errorSamples.push(`Row ${idx + 1}: invalid materialCode/name/batchNumber/qty`);
          return;
        }
        if (seenKeys.has(batchNumber)) {
          skippedCount += 1;
          return;
        }
        seenKeys.add(batchNumber);
        const existingIdx = list.findIndex((b) => b.organisation_id === orgId && b.batchNumber === batchNumber);
        if (existingIdx >= 0) {
          if (allowUpdate) {
            list[existingIdx] = {
              ...list[existingIdx],
              qty,
              binLocation: String(row.binLocation || list[existingIdx].binLocation),
              unitCost: Number(row.unitCost) || list[existingIdx].unitCost,
            };
            updatedCount += 1;
          } else {
            skippedCount += 1;
          }
          return;
        }
        list.push({
          id: `stk-imp-${crypto.randomUUID().slice(0, 8)}`,
          organisation_id: orgId,
          materialCode,
          materialName,
          materialType: (row.materialType === 'PM' || row.materialType === 'FG' ? row.materialType : 'RM'),
          batchNumber,
          qty,
          uom: String(row.uom || 'KG').trim(),
          unitCost: Number(row.unitCost) || 0,
          reorderLevel: Number(row.reorderLevel) || 10,
          binLocation: String(row.binLocation || 'STAGE-01'),
          rackZone: String(row.rackZone || 'ZONE-A'),
          mfgDate: String(row.mfgDate || new Date().toISOString().slice(0, 10)),
          expiryDate: String(row.expiryDate || '2028-12-31'),
          qcStatus: 'QUALITY_HOLD',
          receivedDate: new Date().toISOString().slice(0, 10),
        });
        importedCount += 1;
      });
      nextDb.stockBatches = list;
    } else if (def.key === 'equipment' || def.key === 'machines' || def.key === 'instruments') {
      const list = [...nextDb.equipment];
      rawRows.forEach((row, idx) => {
        const equipmentCode = String(row.equipmentCode || '').trim();
        const name = String(row.name || '').trim();
        if (!equipmentCode || !name) {
          failedCount += 1;
          errorSamples.push(`Row ${idx + 1}: missing equipmentCode or name`);
          return;
        }
        const existingIdx = list.findIndex((e) => e.organisation_id === orgId && e.equipmentCode === equipmentCode);
        if (existingIdx >= 0) {
          if (allowUpdate) {
            list[existingIdx] = { ...list[existingIdx], name, location: String(row.location || list[existingIdx].location) };
            updatedCount += 1;
          } else {
            skippedCount += 1;
          }
          return;
        }
        list.push({
          id: `eq-imp-${crypto.randomUUID().slice(0, 8)}`,
          organisation_id: orgId,
          equipmentCode,
          name,
          assetCategory: def.key === 'instruments' ? 'INSTRUMENT' : 'MACHINE',
          department: String(row.department || 'Production'),
          location: String(row.location || 'Main Plant'),
          dqStatus: 'PASSED',
          iqStatus: 'PASSED',
          oqStatus: 'PASSED',
          pqStatus: 'PENDING',
          qualificationDue: '2027-12-31',
          calibrationDue: String(row.calibrationDue || '2027-06-30'),
          calibrationStatus: 'VALID',
          pmFrequencyDays: 90,
          nextPmDate: '2027-03-31',
          operationalStatus: 'AVAILABLE',
        });
        importedCount += 1;
      });
      nextDb.equipment = list;
    } else {
      // Store remaining master registries in centralized suiteRecords tagged with masterKey (zero duplication)
      const list = [...(nextDb.suiteRecords ?? [])];
      const suiteKey = (def.permissionModule.startsWith('suite_') ? def.permissionModule : 'suite_master_sheet') as 'suite_master_sheet';
      rawRows.forEach((row, idx) => {
        const recordCode = String(row[def.uniqueField] || '').trim();
        const title = String(row.title || row.name || '').trim();
        if (!recordCode || !title) {
          failedCount += 1;
          errorSamples.push(`Row ${idx + 1}: missing ${def.uniqueField} or title`);
          return;
        }
        if (seenKeys.has(recordCode)) {
          skippedCount += 1;
          return;
        }
        seenKeys.add(recordCode);
        const existingIdx = list.findIndex((r) => r.organisation_id === orgId && r.recordCode === recordCode && !r.isDeleted);
        if (existingIdx >= 0) {
          if (allowUpdate) {
            list[existingIdx] = {
              ...list[existingIdx],
              title,
              department: String(row.department || list[existingIdx].department),
              status: String(row.status || list[existingIdx].status),
              updatedAt: new Date().toISOString(),
            };
            updatedCount += 1;
          } else {
            skippedCount += 1;
          }
          return;
        }
        list.unshift({
          id: `mst-${crypto.randomUUID().slice(0, 8)}`,
          organisation_id: orgId,
          moduleKey: suiteKey,
          recordCode,
          title,
          ownerName: actor.name,
          department: String(row.department || actor.department),
          status: String(row.status || 'ACTIVE'),
          version: String(row.version || '1.0'),
          data: { masterKey: def.key, masterLabel: def.label },
          createdByUserId: actor.id,
          createdByName: actor.name,
          createdAt: new Date().toISOString(),
        });
        importedCount += 1;
      });
      nextDb.suiteRecords = list;
    }

    const logEntry: BulkMasterImportLog = {
      id: `bmh-${crypto.randomUUID().slice(0, 8)}`,
      organisation_id: orgId,
      masterKey: def.key,
      masterLabel: def.label,
      mode: 'IMPORT',
      fileName,
      totalRows: rawRows.length,
      importedCount,
      updatedCount,
      skippedCount,
      failedCount,
      actorUserId: actor.id,
      actorName: actor.name,
      timestamp: new Date().toISOString(),
      errorSamples: errorSamples.slice(0, 20),
    };
    nextDb.bulkMasterHistory = [logEntry, ...(nextDb.bulkMasterHistory ?? [])].slice(0, 200);
    nextDb.auditLogs = appendServerAudit(nextDb, actor, orgId, {
      module: 'Bulk Master Hub',
      action: 'CREATE',
      recordRef: `${def.key.toUpperCase()} (${fileName})`,
      oldValue: `${rawRows.length} row(s) uploaded`,
      newValue: `Imported ${importedCount}, Updated ${updatedCount}, Skipped ${skippedCount}, Failed ${failedCount}`,
    });
    save(nextDb);
    res.json({ ok: true, summary: logEntry, errors: errorSamples });
  });

  // ===========================================================================
  // 4. SUPER-SUPER ADMIN CENTRALIZED INTEGRATION MANAGEMENT HUB
  // ===========================================================================
  router.get('/admin/integrations/registry', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!isSuperSuperAdmin(actor)) {
      res.status(403).json({ ok: false, error: 'Integration Management Dashboard is restricted to Super-Super Admin.' });
      return;
    }
    const db = getErpStoreSync();
    const saved = db.integrationConfigs ?? [];
    const backup = getStoreBackupMeta();
    const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());

    const allCatalog: IntegrationCatalogEntry[] = [
      ...INTEGRATION_CATALOG,
      ...(db.customIntegrations ?? []),
    ];
    const items = allCatalog.map((cat) => {
      const existing = saved.find((s) => s.serviceId === cat.id);
      if (cat.id === 'DATABASE_SERVICES') {
        return {
          catalog: cat,
          config: {
            serviceId: cat.id,
            enabled: true,
            endpointUrl: 'Local Atomic Store',
            webhookUrl: '',
            timeoutMs: 0,
            retryCount: 0,
            nonSecretParams: {},
            hasSecret: false,
            status: (backup.primaryExists ? 'CONNECTED' : 'PENDING_VERIFICATION') as IntegrationStatus,
            lastMessage: backup.backupExists
              ? 'Primary store and rolling backup snapshot verified.'
              : 'Primary store active; rolling backup pending next write.',
            lastTestedAt: new Date().toISOString(),
          },
        };
      }
      if (cat.id === 'BACKUP_SERVICES') {
        return {
          catalog: cat,
          config: {
            serviceId: cat.id,
            enabled: true,
            endpointUrl: 'Rolling Backup Snapshot',
            webhookUrl: '',
            timeoutMs: 0,
            retryCount: 0,
            nonSecretParams: {},
            hasSecret: false,
            status: (backup.backupExists ? 'CONNECTED' : 'PENDING_VERIFICATION') as IntegrationStatus,
            lastMessage: backup.backupExists ? 'Rolling backup verified on disk.' : 'Awaiting first backup write.',
            lastTestedAt: new Date().toISOString(),
          },
        };
      }
      if (cat.id === 'AUTH_SERVICES' || cat.id === 'BARCODE_QR_SERVICE') {
        return {
          catalog: cat,
          config: {
            serviceId: cat.id,
            enabled: true,
            endpointUrl: cat.defaultEndpointHint,
            webhookUrl: '',
            timeoutMs: 0,
            retryCount: 0,
            nonSecretParams: {},
            hasSecret: false,
            status: 'CONNECTED' as IntegrationStatus,
            lastMessage: 'Built-in server/client service active.',
            lastTestedAt: new Date().toISOString(),
          },
        };
      }
      if (cat.id === 'AI_SERVICES') {
        return {
          catalog: cat,
          config: {
            serviceId: cat.id,
            enabled: geminiConfigured,
            endpointUrl: 'Server GEMINI_API_KEY',
            webhookUrl: '',
            timeoutMs: 15000,
            retryCount: 1,
            nonSecretParams: {},
            hasSecret: geminiConfigured,
            status: (geminiConfigured ? 'PENDING_VERIFICATION' : 'NOT_CONFIGURED') as IntegrationStatus,
            lastMessage: geminiConfigured
              ? 'Environment key detected; run live AI prompt to verify.'
              : 'GEMINI_API_KEY is not configured in server secrets.',
          },
        };
      }
      return {
        catalog: cat,
        config: existing
          ? sanitizeIntegrationForClient(existing)
          : {
              serviceId: cat.id,
              enabled: false,
              endpointUrl: '',
              webhookUrl: '',
              timeoutMs: 5000,
              retryCount: 2,
              nonSecretParams: {},
              hasSecret: false,
              status: 'NOT_CONFIGURED' as IntegrationStatus,
              lastMessage: 'Not configured — enter endpoint & credentials, then run Test Connection.',
            },
      };
    });

    res.json({
      ok: true,
      items,
      logs: (db.integrationLogs ?? []).slice(0, 60),
    });
  });

  router.put('/admin/integrations/:serviceId/config', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!isSuperSuperAdmin(actor)) {
      res.status(403).json({ ok: false, error: 'Restricted to Super-Super Admin.' });
      return;
    }
    const db = getErpStoreSync();
    const cat = [...INTEGRATION_CATALOG, ...(db.customIntegrations ?? [])].find((c) => c.id === req.params.serviceId);
    if (!cat) {
      res.status(404).json({ ok: false, error: 'Unknown integration service.' });
      return;
    }
    const existing = (db.integrationConfigs ?? []).find((s) => s.serviceId === cat.id);
    const endpointUrl = String(req.body?.endpointUrl || '').trim();
    const webhookUrl = String(req.body?.webhookUrl || '').trim();
    if (endpointUrl && !validateProbeUrl(endpointUrl).ok) {
      res.status(400).json({ ok: false, error: validateProbeUrl(endpointUrl).error });
      return;
    }
    const plainSecret = String(req.body?.secretValue || '').trim();
    const encryptedSecret = plainSecret ? encryptSecret(plainSecret) : existing?.encryptedSecret;
    const nonSecretParams: Record<string, string> = {};
    if (req.body?.nonSecretParams && typeof req.body.nonSecretParams === 'object') {
      for (const [k, v] of Object.entries(req.body.nonSecretParams as Record<string, unknown>)) {
        if (!/secret|password|token|key/i.test(k)) {
          nonSecretParams[k] = String(v ?? '').trim().slice(0, 200);
        }
      }
    }

    // Saving credentials NEVER marks a service as CONNECTED — strictly PENDING_VERIFICATION!
    const nextCfg: IntegrationServiceConfig = {
      serviceId: cat.id,
      enabled: Boolean(req.body?.enabled),
      endpointUrl,
      webhookUrl,
      timeoutMs: Math.max(1500, Math.min(15000, Number(req.body?.timeoutMs) || 5000)),
      retryCount: Math.max(0, Math.min(5, Number(req.body?.retryCount) || 2)),
      nonSecretParams,
      encryptedSecret,
      status: endpointUrl ? 'PENDING_VERIFICATION' : 'NOT_CONFIGURED',
      lastMessage: endpointUrl
        ? 'Configuration saved encrypted on server. Run Test Connection to verify connectivity.'
        : 'Endpoint URL cleared; status reset to Not Configured.',
      updatedByUserId: actor.id,
      updatedByName: actor.name,
      updatedAt: new Date().toISOString(),
    };

    const log: IntegrationAuditLog = {
      id: `ilg-${crypto.randomUUID().slice(0, 8)}`,
      serviceId: cat.id,
      action: 'CONFIG_UPDATE',
      status: nextCfg.status,
      message: `Updated configuration (secret ${plainSecret ? 'rotated & encrypted' : 'unchanged'}).`,
      actorUserId: actor.id,
      actorName: actor.name,
      timestamp: new Date().toISOString(),
    };
    const nextDb: ErpDatabaseState = {
      ...db,
      integrationConfigs: [...(db.integrationConfigs ?? []).filter((s) => s.serviceId !== cat.id), nextCfg],
      integrationLogs: [log, ...(db.integrationLogs ?? [])].slice(0, 200),
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, resolveEffectiveOrg(actor), {
      module: 'Integration Hub',
      action: 'UPDATE',
      recordRef: cat.id,
      oldValue: existing?.status || 'NOT_CONFIGURED',
      newValue: `${nextCfg.status} | enabled=${nextCfg.enabled}`,
    });
    saveErpStore(nextDb);
    res.json({ ok: true, config: sanitizeIntegrationForClient(nextCfg) });
  });

  router.post('/admin/integrations/:serviceId/test', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!isSuperSuperAdmin(actor)) {
      res.status(403).json({ ok: false, error: 'Restricted to Super-Super Admin.' });
      return;
    }
    const db = getErpStoreSync();
    const cat = [...INTEGRATION_CATALOG, ...(db.customIntegrations ?? [])].find((c) => c.id === req.params.serviceId);
    if (!cat) {
      res.status(404).json({ ok: false, error: 'Unknown integration service.' });
      return;
    }
    const existing = (db.integrationConfigs ?? []).find((s) => s.serviceId === cat.id);
    if (!existing?.endpointUrl) {
      res.status(400).json({ ok: false, error: 'Configure a valid Endpoint URL before testing connectivity.' });
      return;
    }
    const probe = await runHttpProbe(existing.endpointUrl, existing.timeoutMs);
    const nowIso = new Date().toISOString();
    const updated: IntegrationServiceConfig = {
      ...existing,
      status: probe.status,
      lastTestedAt: nowIso,
      lastConnectedAt: probe.status === 'CONNECTED' ? nowIso : existing.lastConnectedAt,
      lastMessage: probe.message,
    };
    const log: IntegrationAuditLog = {
      id: `ilg-${crypto.randomUUID().slice(0, 8)}`,
      serviceId: cat.id,
      action: 'TEST_CONNECTION',
      status: probe.status,
      message: probe.message,
      actorUserId: actor.id,
      actorName: actor.name,
      timestamp: nowIso,
    };
    const nextDb: ErpDatabaseState = {
      ...db,
      integrationConfigs: [...(db.integrationConfigs ?? []).filter((s) => s.serviceId !== cat.id), updated],
      integrationLogs: [log, ...(db.integrationLogs ?? [])].slice(0, 200),
    };
    saveErpStore(nextDb);
    res.json({ ok: true, config: sanitizeIntegrationForClient(updated), probe });
  });

  // ===========================================================================
  // 5. SCADA TEMPERATURE & RELATIVE HUMIDITY MONITORING (NO FAKE READINGS)
  // ===========================================================================
  router.get('/erp/scada/zones', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!checkUserPrivilege(actor, 'pm', 'view') && !checkUserPrivilege(actor, 'wm', 'view') && !checkUserPrivilege(actor, 'qm', 'view')) {
      res.status(403).json({ ok: false, error: 'SCADA Monitoring requires PM, WM, or QM View privilege.' });
      return;
    }
    const { db } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.query?.orgId || ''));
    const zones = (db.scadaZones ?? []).filter((z) => z.organisation_id === orgId);
    const readings = (db.scadaReadings ?? []).filter((r) => r.organisation_id === orgId).slice(0, 250);
    res.json({ ok: true, zones, readings });
  });

  router.post('/erp/scada/zones', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!checkUserPrivilege(actor, 'pm', 'add') && !checkUserPrivilege(actor, 'wm', 'edit')) {
      res.status(403).json({ ok: false, error: 'Configuring SCADA zones requires PM Add or WM Edit privilege.' });
      return;
    }
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
    const raw = req.body ?? {};
    const zoneCode = String(raw.zoneCode || '').trim().toUpperCase();
    const zoneName = String(raw.zoneName || '').trim();
    const sensorId = String(raw.sensorId || '').trim().toUpperCase();
    if (!zoneCode || !zoneName || !sensorId) {
      res.status(400).json({ ok: false, error: 'Zone Code, Zone Name, and Sensor ID are required.' });
      return;
    }
    const serverHost = String(raw.serverHost || '').trim();
    const zone: ScadaZoneConfig = {
      id: `scz-${crypto.randomUUID().slice(0, 8)}`,
      organisation_id: orgId,
      zoneCode,
      zoneName,
      warehouseLocation: String(raw.warehouseLocation || 'Main Warehouse').trim(),
      sensorId,
      protocol: (['MODBUS_TCP', 'MODBUS_RTU', 'OPC_UA', 'MQTT', 'HTTP_GATEWAY'].includes(raw.protocol) ? raw.protocol : 'MODBUS_TCP') as ScadaProtocol,
      serverHost,
      port: Number(raw.port) || 502,
      deviceTagTemp: String(raw.deviceTagTemp || 'HOLDING_40001').trim(),
      deviceTagRh: String(raw.deviceTagRh || 'HOLDING_40002').trim(),
      pollIntervalSec: Math.max(10, Number(raw.pollIntervalSec) || 60),
      timeoutMs: Math.max(1000, Math.min(15000, Number(raw.timeoutMs) || 5000)),
      tempMinC: Number(raw.tempMinC ?? 15),
      tempMaxC: Number(raw.tempMaxC ?? 25),
      rhMinPct: Number(raw.rhMinPct ?? 30),
      rhMaxPct: Number(raw.rhMaxPct ?? 65),
      calibrationRef: String(raw.calibrationRef || '').trim(),
      calibrationDueDate: String(raw.calibrationDueDate || '').trim(),
      enabled: Boolean(serverHost),
      connectionStatus: serverHost ? 'PENDING_VERIFICATION' : 'NOT_CONFIGURED',
      updatedAt: new Date().toISOString(),
    };
    const nextDb: ErpDatabaseState = {
      ...db,
      scadaZones: [zone, ...(db.scadaZones ?? [])],
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, orgId, {
      module: 'SCADA Monitoring',
      action: 'CREATE',
      recordRef: zone.zoneCode,
      oldValue: '',
      newValue: `${zone.protocol} ${zone.sensorId} (${zone.connectionStatus})`,
    });
    save(nextDb);
    res.json({ ok: true, zone });
  });

  router.post('/erp/scada/zones/:id/test', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!checkUserPrivilege(actor, 'pm', 'edit') && !checkUserPrivilege(actor, 'wm', 'edit')) {
      res.status(403).json({ ok: false, error: 'Testing SCADA connection requires PM or WM Edit privilege.' });
      return;
    }
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
    const zone = (db.scadaZones ?? []).find((z) => z.id === req.params.id && z.organisation_id === orgId);
    if (!zone) {
      res.status(404).json({ ok: false, error: 'SCADA zone not found.' });
      return;
    }
    if (!zone.serverHost) {
      res.status(400).json({ ok: false, error: 'Configure a gateway endpoint URL before testing.' });
      return;
    }
    const candidateUrl = zone.serverHost.startsWith('http')
      ? zone.serverHost
      : `http://${zone.serverHost}:${zone.port}`;
    const probe = await runHttpProbe(candidateUrl, zone.timeoutMs);
    const updated: ScadaZoneConfig = {
      ...zone,
      connectionStatus: probe.status,
      lastVerifiedAt: new Date().toISOString(),
      lastError: probe.status === 'CONNECTED' ? undefined : probe.message,
      updatedAt: new Date().toISOString(),
    };
    const nextDb: ErpDatabaseState = {
      ...db,
      scadaZones: (db.scadaZones ?? []).map((z) => (z.id === zone.id ? updated : z)),
    };
    save(nextDb);
    res.json({ ok: true, zone: updated, probe });
  });

  router.post('/erp/scada/zones/:id/ingest', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!checkUserPrivilege(actor, 'pm', 'add') && !checkUserPrivilege(actor, 'wm', 'add')) {
      res.status(403).json({ ok: false, error: 'Recording SCADA readings requires PM or WM Add privilege.' });
      return;
    }
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
    const zone = (db.scadaZones ?? []).find((z) => z.id === req.params.id && z.organisation_id === orgId);
    if (!zone) {
      res.status(404).json({ ok: false, error: 'SCADA zone not found.' });
      return;
    }
    const temperatureC = Number(req.body?.temperatureC);
    const humidityPct = Number(req.body?.humidityPct);
    if (!Number.isFinite(temperatureC) || !Number.isFinite(humidityPct)) {
      res.status(400).json({ ok: false, error: 'Valid numeric temperatureC and humidityPct values are required.' });
      return;
    }
    const tempHigh = temperatureC > zone.tempMaxC;
    const tempLow = temperatureC < zone.tempMinC;
    const rhHigh = humidityPct > zone.rhMaxPct;
    const rhLow = humidityPct < zone.rhMinPct;
    const count = [tempHigh, tempLow, rhHigh, rhLow].filter(Boolean).length;
    const alarmState: ScadaReadingEntry['alarmState'] =
      count > 1 ? 'MULTI_ALARM' : tempHigh ? 'TEMP_HIGH' : tempLow ? 'TEMP_LOW' : rhHigh ? 'RH_HIGH' : rhLow ? 'RH_LOW' : 'NORMAL';

    const reading: ScadaReadingEntry = {
      id: `scr-${crypto.randomUUID().slice(0, 8)}`,
      organisation_id: orgId,
      zoneId: zone.id,
      sensorId: zone.sensorId,
      temperatureC: round2(temperatureC),
      humidityPct: round2(humidityPct),
      alarmState,
      source: req.body?.source === 'VERIFIED_GATEWAY' ? 'VERIFIED_GATEWAY' : 'AUTHORIZED_MANUAL_LOG',
      recordedAt: new Date().toISOString(),
    };
    const nextDb: ErpDatabaseState = {
      ...db,
      scadaReadings: [reading, ...(db.scadaReadings ?? [])].slice(0, 1000),
    };
    if (alarmState !== 'NORMAL') {
      nextDb.auditLogs = appendServerAudit(nextDb, actor, orgId, {
        module: 'SCADA Monitoring',
        action: 'UPDATE',
        recordRef: `${zone.zoneCode}/${zone.sensorId}`,
        oldValue: `Limits ${zone.tempMinC}–${zone.tempMaxC}°C / ${zone.rhMinPct}–${zone.rhMaxPct}%RH`,
        newValue: `ALARM ${alarmState}: ${reading.temperatureC}°C, ${reading.humidityPct}%RH`,
      });
    }
    save(nextDb);
    res.json({ ok: true, reading });
  });

  // ===========================================================================
  // 6. SUPER-SUPER ADMIN — ADD CUSTOM INTEGRATION (CATEGORIES A–G)
  // ===========================================================================
  router.post('/admin/integrations/custom', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!isSuperSuperAdmin(actor)) {
      res.status(403).json({ ok: false, error: 'Only Super-Super Admin can register new integrations.' });
      return;
    }
    const raw = req.body ?? {};
    const name = String(raw.name || '').trim();
    const category = String(raw.category || 'Custom Connector').trim();
    const description = String(raw.description || '').trim();
    const validGroups = new Set<string>(INTEGRATION_GROUPS.map((g) => g.id));
    const groupId = (validGroups.has(String(raw.groupId)) ? String(raw.groupId) : 'EXTERNAL_ERP') as IntegrationGroupId;
    const endpointHint = String(raw.defaultEndpointHint || '').trim();
    if (!name || name.length < 3) {
      res.status(400).json({ ok: false, error: 'Integration name (min 3 characters) is required.' });
      return;
    }
    if (endpointHint && !validateProbeUrl(endpointHint).ok) {
      res.status(400).json({ ok: false, error: validateProbeUrl(endpointHint).error });
      return;
    }
    const slug = name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 28);
    const id = `CUSTOM_${slug}_${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
    const entry: IntegrationCatalogEntry = {
      id,
      groupId,
      category,
      name,
      description: description || `Custom ${category} connector configured by Super-Super Admin.`,
      supportsHttpProbe: true,
      defaultEndpointHint: endpointHint || 'https://api.example.com/health',
      credentialFields: [
        { key: 'authScheme', label: 'Auth Header Scheme', placeholder: 'Bearer' },
        { key: 'apiKey', label: 'API Key / Secret Token', secret: true },
      ],
    };
    const db = getErpStoreSync();
    const nextDb: ErpDatabaseState = {
      ...db,
      customIntegrations: [entry, ...(db.customIntegrations ?? [])],
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, resolveEffectiveOrg(actor), {
      module: 'Integration Hub',
      action: 'CREATE',
      recordRef: id,
      oldValue: '',
      newValue: `Registered custom integration "${name}" in ${groupId}`,
    });
    saveErpStore(nextDb);
    res.json({ ok: true, integration: entry });
  });

  // ===========================================================================
  // 7. MANDATORY PASSWORD-VERIFIED E-SIGN ENGINE & VERIFICATION REPORT
  // ===========================================================================
  router.get('/erp/esign/records', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const { db } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
    const recordRef = String(req.query.recordRef || '').trim();
    const records = (db.esignRecords ?? []).filter(
      (r) => r.organisation_id === orgId && (!recordRef || r.recordRef === recordRef)
    );
    res.json({ ok: true, records: records.slice(0, 250) });
  });

  router.post('/erp/esign/execute', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.isGuest || req.isGuestSession) {
      res.status(403).json({
        ok: false,
        error: 'Password-verified E-Sign is disabled in Guest Sandbox sessions. Sign in with your individual account.',
      });
      return;
    }
    const raw = req.body ?? {};
    const password = String(raw.password || '');
    if (!password || !actor.passwordHash || !verifySecret(password, actor.passwordHash)) {
      res.status(401).json({
        ok: false,
        error: 'Invalid individual account password. E-Sign authorization rejected.',
      });
      return;
    }

    const allowedDecisions: ESignDecision[] = ['APPROVE', 'REJECT', 'RETURN_FOR_CORRECTION', 'HOLD'];
    const decision = allowedDecisions.includes(raw.decision) ? (raw.decision as ESignDecision) : 'APPROVE';
    const comments = String(raw.comments || '').trim();
    if (decision !== 'APPROVE' && comments.length < 4) {
      res.status(400).json({ ok: false, error: 'Remarks (min 4 chars) are required for Reject, Return, or Hold.' });
      return;
    }

    const moduleKey = String(raw.moduleKey || '').trim();
    const recordId = String(raw.recordId || '').trim();
    const recordRef = String(raw.recordRef || recordId).trim();
    const stage = String(raw.stage || 'FINAL_APPROVAL').trim();
    const documentVersion = String(raw.documentVersion || 'v1.0').trim();
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(raw.orgId || ''));

    // Enforce Maker-Checker + update target SuiteRecord when executing on Modules 5–11
    let updatedSuiteRecord: SuiteRecord | undefined;
    let nextSuiteRecords = db.suiteRecords;
    let moduleLabel = String(raw.moduleLabel || moduleKey).trim();

    if (isSuiteModuleKey(moduleKey)) {
      const def = SUITE_MODULE_MAP[moduleKey];
      moduleLabel = def.label;
      if (!checkUserPrivilege(actor, moduleKey, 'approve')) {
        res.status(403).json({ ok: false, error: `Approve privilege required for ${def.label}.` });
        return;
      }
      const target = (db.suiteRecords ?? []).find(
        (r) => r.id === recordId && r.organisation_id === orgId && r.moduleKey === moduleKey && !r.isDeleted
      );
      if (!target) {
        res.status(404).json({ ok: false, error: 'Target record not found.' });
        return;
      }
      if (decision === 'APPROVE' && def.requiresMakerChecker && !isSuperSuperAdmin(actor)) {
        const sep = assertMakerCheckerSeparation(actor, [
          target.createdByUserId,
          target.lastModifiedByUserId,
        ]);
        if (sep.conflict && !sep.isOverrideEligible) {
          res.status(403).json({
            ok: false,
            error: 'Maker-Checker separation prevents self-approval of a record you created or modified.',
          });
          return;
        }
      }
      const nowIso = new Date().toISOString();
      const nextStatus =
        decision === 'APPROVE'
          ? def.statusOptions.find((s) => /APPROVED|EFFECTIVE|RELEASED|CLOSED|ACTIVE|LOCKED|VERIFIED|DELIVERED/i.test(s)) ||
            'APPROVED'
          : decision === 'REJECT'
            ? 'REJECTED'
            : decision === 'RETURN_FOR_CORRECTION'
              ? 'RETURNED_FOR_CORRECTION'
              : 'ON_HOLD';
      updatedSuiteRecord = {
        ...target,
        status: nextStatus,
        approvedByUserId: decision === 'APPROVE' ? actor.id : target.approvedByUserId,
        approvedByName: decision === 'APPROVE' ? actor.name : target.approvedByName,
        approvedAt: decision === 'APPROVE' ? nowIso : target.approvedAt,
        lastModifiedByUserId: actor.id,
        lastModifiedByName: actor.name,
        updatedAt: nowIso,
      };
      nextSuiteRecords = (db.suiteRecords ?? []).map((r) => (r.id === target.id ? updatedSuiteRecord! : r));
    }

    const meaningMap: Record<ESignDecision, SignatureMeaning> = {
      APPROVE: 'APPROVED',
      REJECT: 'REJECTED',
      RETURN_FOR_CORRECTION: 'RETURNED_FOR_CORRECTION',
      HOLD: 'HOLD',
    };
    const proof = createFormalSignatureProof({
      organisationId: orgId,
      userId: actor.id,
      userName: actor.name,
      userRole: actor.roleTitle,
      recordId,
      recordRef,
      moduleKey,
      documentVersion,
      meaning: meaningMap[decision] || 'REVIEWED',
      documentSnapshot: { moduleKey, recordId, recordRef, stage, decision, documentVersion, snapshot: raw.documentSnapshot ?? null },
      reasonForChange: comments,
      mfaVerified: Boolean(actor.mfaEnabled),
      ipOrDeviceInfo: String(req.ip || req.socket?.remoteAddress || 'unknown'),
    });

    const esign: ESignRecord = {
      id: proof.signatureId,
      organisation_id: orgId,
      moduleKey,
      moduleLabel,
      recordId,
      recordRef,
      stage,
      decision,
      verificationMethod: 'PASSWORD_REENTRY',
      verificationStatus: 'VERIFIED',
      approverUserId: actor.id,
      approverName: actor.name,
      approverEmpCode: actor.linkedEmployeeCode || actor.id,
      approverRole: actor.roleTitle,
      comments,
      documentVersion,
      documentHashSha256: proof.documentHashSha256,
      ipAddress: String(req.ip || req.socket?.remoteAddress || 'unknown'),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 180),
      signedAt: proof.signedAt,
    };

    const nextDb: ErpDatabaseState = {
      ...db,
      suiteRecords: nextSuiteRecords,
      esignRecords: [esign, ...(db.esignRecords ?? [])].slice(0, 1000),
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, orgId, {
      module: moduleLabel,
      action: 'E_SIGN',
      recordRef,
      oldValue: stage,
      newValue: `${decision} | Sig:${proof.signatureId} | Key:${proof.signingKeyRef} | Digest:${proof.signatureDigest.slice(0, 12)} | DocSHA256:${proof.documentHashSha256.slice(0, 12)}${comments ? ` | ${comments}` : ''}`,
      reasonForChange: comments || undefined,
      ipOrDeviceInfo: String(req.ip || req.socket?.remoteAddress || 'unknown'),
    });
    save(nextDb);
    res.json({
      ok: true,
      message: `${decision.replace(/_/g, ' ')} recorded with cryptographically bound E-Sign (${esign.id}).`,
      esign,
      proof: {
        signatureId: proof.signatureId,
        signingKeyRef: proof.signingKeyRef,
        algorithm: proof.algorithm,
        documentHashSha256: proof.documentHashSha256,
        signatureDigest: proof.signatureDigest,
        signedAt: proof.signedAt,
      },
      record: updatedSuiteRecord,
    });
  });

  // ---------------- UNIVERSAL WORKFLOW AUTOMATION POLICIES ----------------
  router.get('/erp/workflow-policies', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const { db } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.query.orgId || ''));
    const policies = db.workflowPolicies?.[orgId] ?? DEFAULT_WORKFLOW_POLICIES;
    res.json({ ok: true, orgId, policies });
  });

  router.put('/erp/workflow-policies', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (
      actor.isGuest ||
      req.isGuestSession ||
      (!actor.isSuperAdmin && !actor.isSuperDeveloper && actor.roleTemplate !== 'SUPER_ADMIN')
    ) {
      res.status(403).json({
        ok: false,
        error: 'Only Organisation Super Admin or Super-Super Admin may update universal workflow policies.',
      });
      return;
    }
    const { db, save } = loadSuiteContext(req);
    const orgId = resolveEffectiveOrg(actor, String(req.body?.orgId || ''));
    const incoming = Array.isArray(req.body?.policies) ? (req.body.policies as WorkflowPolicyRule[]) : null;
    if (!incoming || incoming.length === 0) {
      res.status(400).json({ ok: false, error: 'Policies array is required.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const allowedDomains = new Set(DEFAULT_WORKFLOW_POLICIES.map((p) => p.domain));
    const sanitized: WorkflowPolicyRule[] = incoming
      .filter((p) => p && typeof p.id === 'string' && allowedDomains.has(p.domain))
      .map((p) => ({
        id: p.id.slice(0, 40),
        domain: p.domain,
        label: String(p.label || p.domain).slice(0, 120),
        slaHours: Math.max(1, Math.min(720, Math.round(Number(p.slaHours) || 24))),
        requireESign: Boolean(p.requireESign),
        makerChecker: Boolean(p.makerChecker),
        escalationRole: String(p.escalationRole || 'Department Head').slice(0, 80),
        autoReminder: Boolean(p.autoReminder),
        delegationEnabled: Boolean(p.delegationEnabled),
        updatedBy: actor.name,
        updatedAt: nowIso,
      }));
    if (sanitized.length === 0) {
      res.status(400).json({ ok: false, error: 'No valid workflow policy rules supplied.' });
      return;
    }
    const nextDb: ErpDatabaseState = {
      ...db,
      workflowPolicies: {
        ...(db.workflowPolicies ?? {}),
        [orgId]: sanitized,
      },
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, orgId, {
      module: 'Universal Workflow Engine',
      action: 'UPDATE',
      recordRef: `WF-POLICY-${orgId}`,
      oldValue: 'PREVIOUS_POLICIES',
      newValue: `${sanitized.length} policy rule(s) updated (E-Sign enforced: ${sanitized.filter((p) => p.requireESign).length})`,
    });
    save(nextDb);
    res.json({ ok: true, orgId, policies: sanitized, message: 'Workflow policies saved and audited.' });
  });
}
