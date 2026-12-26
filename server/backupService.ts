import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ErpDatabaseState } from '../src/types/erp.ts';
import { loadAndValidateEnv, resolveWritableDataDir } from './envConfig.ts';

function getBackupsDir(): string {
  return path.resolve(resolveWritableDataDir(), 'backups');
}

const TENANT_COLLECTIONS = [
  'vendors',
  'purchaseRequisitions',
  'rfqs',
  'purchaseOrders',
  'stockBatches',
  'grns',
  'dispensings',
  'boms',
  'productionOrders',
  'bmrs',
  'bprs',
  'campaigns',
  'customers',
  'quotations',
  'salesOrders',
  'dispatches',
  'glEntries',
  'apInvoices',
  'arInvoices',
  'costCenters',
  'profitCenters',
  'internalOrders',
  'fixedAssets',
  'taxEntries',
  'bankAccounts',
  'treasuryTransfers',
  'transportShipments',
  'stockCounts',
  'serviceTickets',
  'jobRequisitions',
  'lmsCourses',
  'qcLots',
  'sops',
  'deviations',
  'capas',
  'changeControls',
  'equipment',
  'utilityLogs',
  'breakdownTickets',
  'plmFormulas',
  'plmTrials',
  'stabilityStudies',
  'capexProjects',
  'wbsTasks',
  'visitorPasses',
  'vehicleLogs',
  'materialGatePasses',
  'employees',
  'attendanceLogs',
  'leaveRequests',
  'payrollRuns',
  'payslips',
  'exitClearances',
  'e2eTraces',
  'trainingRecords',
  'documents',
  'industryOpsRecords',
  'storeTransfers',
  'pmSchedules',
  'calibrationRecords',
  'marketComplaints',
  'hrLetters',
  'employeeLedgers',
  'eLogTemplates',
  'eLogEntries',
  'weighingBalances',
  'labelTemplates',
  'stockLedger',
  'suiteRecords',
  'ewayBills',
  'grnChecklists',
  'scadaZones',
  'scadaReadings',
  'obycAccountRules',
  'materialDocuments',
  'poHistory',
  'vendorPayments',
  'p2pDocumentLinks',
  'wmStorageTypes',
  'wmBins',
  'storageUnits',
  'warehouseTasks',
  'dispensingBooths',
  'boothLineClearances',
  'partialDrumRecords',
  'tempRhLogs',
  'batchRecalls',
  'electronicSignatures',
  'wmExceptions',
  'ppWorkCenters',
  'ppMasterRecipes',
  'ppProductionVersions',
  'ppPlannedOrders',
  'ppMrns',
  'ppPhaseConfirmations',
  'ppIpqcChecks',
  'ppFgHandovers',
  'ppOrderCostings',
  'ppDeviations',
  'sdEnterpriseAreas',
  'sdPricingConditions',
  'sdInquiries',
  'sdContracts',
  'sdDeliveries',
  'sdCustomerPayments',
  'sdReturnOrders',
  'sdExportDocs',
  'sdGstEinvoiceLogs',
  'sdCreditReleases',
  'tenantNumberSequences',
  'integrationOutbox',
  'foundationApprovals',
  'foundationConfigs',
] as const;

export interface TenantBackupMetadata {
  backupId: string;
  organisationId: string;
  createdAt: string;
  createdBy: string;
  scope: 'TENANT_SNAPSHOT' | 'PRE_RESTORE_SAFETY';
  recordCount: number;
  sha256Checksum: string;
  encrypted: true;
  algorithm: 'aes-256-gcm';
  fileName: string;
}

function getBackupKeyBuffer(): Buffer {
  const cfg = loadAndValidateEnv();
  return crypto.createHash('sha256').update(`dharmendra-backup-v1:${cfg.backupEncryptionKey}`).digest();
}

function ensureBackupsDir(): void {
  const dir = getBackupsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function safeBackupPath(fileName: string): string {
  const dir = getBackupsDir();
  const clean = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(dir, clean);
  if (!resolved.startsWith(dir + path.sep)) {
    throw new Error('Invalid backup path.');
  }
  return resolved;
}

export function encryptBackupPayload(plaintext: string): { envelope: string; checksum: string } {
  const key = getBackupKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope = JSON.stringify({
    v: 1,
    alg: 'aes-256-gcm',
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    data: enc.toString('hex'),
  });
  const checksum = crypto.createHash('sha256').update(plaintext, 'utf8').digest('hex');
  return { envelope, checksum };
}

export function decryptBackupPayload(envelopeRaw: string, expectedChecksum?: string): string {
  const parsed = JSON.parse(envelopeRaw) as { v: number; alg: string; iv: string; tag: string; data: string };
  if (parsed.alg !== 'aes-256-gcm' || !parsed.iv || !parsed.tag || !parsed.data) {
    throw new Error('Unsupported or corrupt encrypted backup envelope.');
  }
  const key = getBackupKeyBuffer();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parsed.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(parsed.tag, 'hex'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(parsed.data, 'hex')),
    decipher.final(),
  ]).toString('utf8');
  if (expectedChecksum) {
    const actual = crypto.createHash('sha256').update(plain, 'utf8').digest('hex');
    if (actual !== expectedChecksum) {
      throw new Error('Backup SHA-256 checksum verification FAILED. Restore aborted.');
    }
  }
  return plain;
}

export function extractTenantSnapshot(db: ErpDatabaseState, orgId: string): {
  snapshot: Record<string, unknown[]>;
  organisation: unknown;
  recordCount: number;
} {
  const normOrg = orgId.trim().toUpperCase();
  const snapshot: Record<string, unknown[]> = {};
  let recordCount = 0;
  for (const col of TENANT_COLLECTIONS) {
    const arr = (db as unknown as Record<string, unknown>)[col];
    if (Array.isArray(arr)) {
      const scoped = arr.filter(
        (item) =>
          item &&
          typeof item === 'object' &&
          String((item as { organisation_id?: string }).organisation_id || '').toUpperCase() === normOrg
      );
      snapshot[col] = scoped;
      recordCount += scoped.length;
    }
  }
  const organisation = db.organisations.find((o) => o.organisation_id.toUpperCase() === normOrg) ?? null;
  return { snapshot, organisation, recordCount };
}

export function createEncryptedTenantBackup(
  db: ErpDatabaseState,
  orgId: string,
  createdBy: string,
  scope: TenantBackupMetadata['scope'] = 'TENANT_SNAPSHOT'
): TenantBackupMetadata {
  ensureBackupsDir();
  const normOrg = orgId.trim().toUpperCase();
  const { snapshot, organisation, recordCount } = extractTenantSnapshot(db, normOrg);
  const backupId = `bkp-${normOrg.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString(36)}`;
  const createdAt = new Date().toISOString();
  const payload = JSON.stringify({ backupId, organisationId: normOrg, createdAt, createdBy, scope, organisation, snapshot });
  const { envelope, checksum } = encryptBackupPayload(payload);
  const fileName = `${backupId}.enc.json`;
  const filePath = safeBackupPath(fileName);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, envelope, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);

  const meta: TenantBackupMetadata = {
    backupId,
    organisationId: normOrg,
    createdAt,
    createdBy,
    scope,
    recordCount,
    sha256Checksum: checksum,
    encrypted: true,
    algorithm: 'aes-256-gcm',
    fileName,
  };
  const indexPath = safeBackupPath('backup-index.json');
  const existing = fs.existsSync(indexPath)
    ? (JSON.parse(fs.readFileSync(indexPath, 'utf8')) as TenantBackupMetadata[])
    : [];
  const nextIndex = [meta, ...existing].slice(0, 200);
  fs.writeFileSync(indexPath, JSON.stringify(nextIndex, null, 2), { encoding: 'utf8', mode: 0o600 });
  return meta;
}

export function listTenantBackups(orgId?: string): TenantBackupMetadata[] {
  ensureBackupsDir();
  const indexPath = safeBackupPath('backup-index.json');
  if (!fs.existsSync(indexPath)) return [];
  const all = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as TenantBackupMetadata[];
  if (!orgId) return all;
  const normOrg = orgId.trim().toUpperCase();
  return all.filter((b) => b.organisationId === normOrg);
}

export function verifyTenantBackup(backupId: string): { valid: boolean; meta?: TenantBackupMetadata; error?: string } {
  const all = listTenantBackups();
  const meta = all.find((b) => b.backupId === backupId);
  if (!meta) return { valid: false, error: 'Backup record not found.' };
  const filePath = safeBackupPath(meta.fileName);
  if (!fs.existsSync(filePath)) return { valid: false, meta, error: 'Encrypted backup file missing from disk.' };
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    decryptBackupPayload(raw, meta.sha256Checksum);
    return { valid: true, meta };
  } catch (err) {
    return { valid: false, meta, error: err instanceof Error ? err.message : 'Checksum verification failed.' };
  }
}

/**
 * Restores ONLY the target organisation's collections from a verified encrypted snapshot.
 * Creates a pre-restore safety snapshot first and NEVER touches other tenants or immutable audit logs.
 */
export function restoreTenantFromBackup(
  db: ErpDatabaseState,
  backupId: string,
  expectedOrgId: string,
  actorName: string
): { nextDb: ErpDatabaseState; preRestoreBackup: TenantBackupMetadata; restoredRecords: number } {
  const normOrg = expectedOrgId.trim().toUpperCase();
  const verification = verifyTenantBackup(backupId);
  if (!verification.valid || !verification.meta) {
    throw new Error(verification.error || 'Backup verification failed.');
  }
  if (verification.meta.organisationId !== normOrg) {
    throw new Error(`Tenant mismatch: backup belongs to ${verification.meta.organisationId}, not ${normOrg}. Restore blocked.`);
  }
  const preRestoreBackup = createEncryptedTenantBackup(db, normOrg, actorName, 'PRE_RESTORE_SAFETY');
  const envelope = fs.readFileSync(safeBackupPath(verification.meta.fileName), 'utf8');
  const plain = decryptBackupPayload(envelope, verification.meta.sha256Checksum);
  const decoded = JSON.parse(plain) as { organisationId: string; snapshot: Record<string, unknown[]> };
  if (decoded.organisationId !== normOrg) {
    throw new Error('Decrypted snapshot organisation ID mismatch. Restore aborted.');
  }

  const nextDb = { ...db } as unknown as Record<string, unknown>;
  let restoredRecords = 0;
  for (const col of TENANT_COLLECTIONS) {
    const currentArr = nextDb[col];
    const incomingArr = decoded.snapshot[col];
    if (Array.isArray(currentArr) && Array.isArray(incomingArr)) {
      const otherTenants = currentArr.filter(
        (item) =>
          !item ||
          typeof item !== 'object' ||
          String((item as { organisation_id?: string }).organisation_id || '').toUpperCase() !== normOrg
      );
      nextDb[col] = [...otherTenants, ...incomingArr];
      restoredRecords += incomingArr.length;
    }
  }
  return {
    nextDb: nextDb as unknown as ErpDatabaseState,
    preRestoreBackup,
    restoredRecords,
  };
}
