import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { ALL_MODULES, buildPrivilegesForRole, createDemoSeedData } from '../src/data/erpDemoSeed.ts';
import { buildDemoIndustryState } from '../src/data/demoIndustryPresets.ts';
import type {
  ActionPrivilege,
  ActivationTokenRecord,
  AuditLogEntry,
  DemoIndustryKey,
  ELogTemplate,
  ErpDatabaseState,
  ErpUser,
  GuestSandboxRole,
  ModuleKey,
  SuiteRecord,
  UserPrivilegeMatrix,
} from '../src/types/erp.ts';
import { loadAndValidateEnv, resolveWritableDataDir } from './envConfig.ts';
import { createDefaultPricingState } from '../src/config/pricing.config.ts';
import {
  checkPostgresHealth,
  isPostgresQueryVerified,
  loadRuntimeStateFromPostgresDetailed,
  PgDiagnosticError,
  saveRuntimeStateToPostgresChecked,
  type RuntimeStateLoadResult,
  type RuntimeStateSaveResult,
} from './pgAdapter.ts';
import {
  buildCfrPart11AuditMeta,
  hasRbacPermission,
  mapModuleKeyToRbacId,
  resolveRoleLevel,
} from '../src/config/rbac.config.ts';
import { buildDefaultObycRules } from './p2pBackbone.ts';
import {
  buildDefaultDispensingBooths,
  buildDefaultWmBins,
  buildDefaultWmStorageTypes,
} from './wmEngine.ts';
import { buildDefaultPpWorkCenters } from './ppEngine.ts';
import { buildDefaultSdEnterpriseAreas } from './sdEngine.ts';
import {
  resolveGranularPermission,
  sanitizeGranularOverrides,
  type GranularAction,
  type GranularPermissionQuery,
} from '../src/config/granularRbac.config.ts';
import {
  SUITE_MODULE_MAP,
  buildSampleSuiteSeeds,
} from '../src/config/enterpriseSuite.config.ts';

function getDataDir(): string {
  return resolveWritableDataDir();
}
function getStorePath(): string {
  return path.resolve(getDataDir(), 'erp-store.json');
}
function getBackupPath(): string {
  return path.resolve(getDataDir(), 'erp-store.backup.json');
}
function getDefaultSandboxStorePath(): string {
  return path.resolve(getDataDir(), 'guest-sandbox-store.json');
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
export const LOCKOUT_DURATION_MS = 3 * 60 * 60 * 1000; // 3 hours
export const MAX_FAILED_LOGIN_ATTEMPTS = 3;

let cachedDb: ErpDatabaseState | null = null;
let cachedDbDir: string | null = null;
let pendingPgWrite: Promise<FlushPostgresResult> | null = null;
let storeWriteSeq = 0;
let lastPgHydrateAt = 0;
let lastPgVersion = 0;
let lastPgLoadError: string | null = null;
let lastPgSaveError: string | null = null;
let lastPgSaveConflict = false;
const cachedSandboxDbs = new Map<DemoIndustryKey, ErpDatabaseState>();

export interface FlushPostgresResult {
  ok: boolean;
  skipped?: boolean;
  conflict?: boolean;
  code?: string;
  error?: string;
  version?: number;
  currentVersion?: number;
}

export interface StoreRequestWriteContext {
  didWrite: boolean;
  preWriteSnapshot: ErpDatabaseState | null;
  preWriteSeq: number;
  preWriteVersion: number;
  lastWriteSeq: number;
  writePromise: Promise<FlushPostgresResult> | null;
}

const storeRequestAls = new AsyncLocalStorage<StoreRequestWriteContext>();

export function runWithStoreRequestContext<T>(fn: () => T): T {
  const ctx: StoreRequestWriteContext = {
    didWrite: false,
    preWriteSnapshot: null,
    preWriteSeq: storeWriteSeq,
    preWriteVersion: lastPgVersion,
    lastWriteSeq: storeWriteSeq,
    writePromise: null,
  };
  return storeRequestAls.run(ctx, fn);
}

export function getStoreRequestWriteMeta(): StoreRequestWriteContext | null {
  return storeRequestAls.getStore() ?? null;
}

export interface RuntimeStatePersistenceBackend {
  load: (stateKey: string) => Promise<RuntimeStateLoadResult<ErpDatabaseState>>;
  save: (
    stateKey: string,
    payload: ErpDatabaseState,
    options?: {
      mergeFn?: (remote: ErpDatabaseState, incoming: ErpDatabaseState) => ErpDatabaseState;
      expectedVersion?: number;
    }
  ) => Promise<RuntimeStateSaveResult<ErpDatabaseState>>;
}

let testBackendOverride: RuntimeStatePersistenceBackend | null = null;

/**
 * Registers a deterministic persistence backend for automated tests (blocked in production).
 */
export function setRuntimeStateBackendForTests(
  backend: RuntimeStatePersistenceBackend | null
): void {
  const cfg = loadAndValidateEnv();
  if (cfg.isProduction && backend !== null) {
    throw new Error('Test persistence backend override is strictly forbidden in production.');
  }
  testBackendOverride = backend;
}

function hasDurableBackendConfigured(): boolean {
  if (testBackendOverride) return true;
  return Boolean(loadAndValidateEnv().databaseUrl);
}

function loadFromActiveBackend(stateKey: string): Promise<RuntimeStateLoadResult<ErpDatabaseState>> {
  if (testBackendOverride) return testBackendOverride.load(stateKey);
  return loadRuntimeStateFromPostgresDetailed<ErpDatabaseState>(stateKey);
}

function saveToActiveBackend(
  stateKey: string,
  payload: ErpDatabaseState,
  options: {
    mergeFn?: (remote: ErpDatabaseState, incoming: ErpDatabaseState) => ErpDatabaseState;
    expectedVersion?: number;
  }
): Promise<RuntimeStateSaveResult<ErpDatabaseState>> {
  if (testBackendOverride) return testBackendOverride.save(stateKey, payload, options);
  return saveRuntimeStateToPostgresChecked<ErpDatabaseState>(stateKey, payload, options);
}

export function getCurrentStoreVersion(): number {
  return lastPgVersion;
}

export function getStoreWriteSeq(): number {
  return storeWriteSeq;
}

export function hasPendingPostgresWrite(): boolean {
  return Boolean(pendingPgWrite);
}

function ensureStoreDir() {
  const dir = getDataDir();
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  } catch {
    // Gracefully skip on strictly read-only environments when Postgres is primary
  }
}

export function isEphemeralVercelWithoutDb(): boolean {
  const cfg = loadAndValidateEnv();
  return !cfg.localDevStoreAllowed && !cfg.databaseUrl;
}

/**
 * Clean, empty ERP database state for production initialization.
 * Contains ZERO demo tenants (no ORG-DEMO), ZERO demo users, and ZERO sample transactions.
 */
export function createEmptyProductionState(): ErpDatabaseState {
  return {
    organisations: [],
    users: [],
    guestDemoRequests: [],
    pricingState: createDefaultPricingState(),
    passwordResetTickets: [],
    activationTokens: [],
    auditLogs: [],
    vendors: [],
    purchaseRequisitions: [],
    rfqs: [],
    purchaseOrders: [],
    stockBatches: [],
    grns: [],
    dispensings: [],
    boms: [],
    productionOrders: [],
    bmrs: [],
    bprs: [],
    campaigns: [],
    customers: [],
    quotations: [],
    salesOrders: [],
    dispatches: [],
    glEntries: [],
    apInvoices: [],
    arInvoices: [],
    costCenters: [],
    profitCenters: [],
    internalOrders: [],
    fixedAssets: [],
    taxEntries: [],
    bankAccounts: [],
    treasuryTransfers: [],
    transportShipments: [],
    stockCounts: [],
    serviceTickets: [],
    jobRequisitions: [],
    lmsCourses: [],
    qcLots: [],
    sops: [],
    deviations: [],
    capas: [],
    changeControls: [],
    equipment: [],
    utilityLogs: [],
    breakdownTickets: [],
    plmFormulas: [],
    plmTrials: [],
    stabilityStudies: [],
    capexProjects: [],
    wbsTasks: [],
    visitorPasses: [],
    vehicleLogs: [],
    materialGatePasses: [],
    employees: [],
    attendanceLogs: [],
    leaveRequests: [],
    payrollRuns: [],
    payslips: [],
    exitClearances: [],
    e2eTraces: [],
    integrationDelegations: [],
  };
}

export type PersistenceMode =
  | 'SUPABASE_POSTGRESQL'
  | 'POSTGRES_UNVERIFIED'
  | 'POSTGRES_LOAD_ERROR'
  | 'POSTGRES_CONFIG_INVALID'
  | 'VERCEL_MISSING_DATABASE_URL'
  | 'DATABASE_NOT_CONFIGURED'
  | 'LOCAL_DEV_STORE';

export function getPersistenceStatus(): {
  mode: PersistenceMode;
  pgVersion: number;
  pgVerified: boolean;
  lastLoadError: string | null;
  lastSaveError: string | null;
} {
  const cfg = loadAndValidateEnv();
  if (cfg.databaseUrlInvalid) {
    const diag = cfg.databaseUrlDiagnostics;
    return {
      mode: 'POSTGRES_CONFIG_INVALID',
      pgVersion: 0,
      pgVerified: false,
      lastLoadError: `DATABASE_URL is invalid (host=${diag.hostname || 'unparsed'}): ${diag.issues.join(' ')}`,
      lastSaveError: lastPgSaveError,
    };
  }
  if (cfg.databaseUrl) {
    if (lastPgLoadError) {
      return {
        mode: 'POSTGRES_LOAD_ERROR',
        pgVersion: lastPgVersion,
        pgVerified: false,
        lastLoadError: lastPgLoadError,
        lastSaveError: lastPgSaveError,
      };
    }
    // Only report SUPABASE_POSTGRESQL after a real database query has succeeded.
    const verified = isPostgresQueryVerified();
    return {
      mode: verified ? 'SUPABASE_POSTGRESQL' : 'POSTGRES_UNVERIFIED',
      pgVersion: lastPgVersion,
      pgVerified: verified,
      lastLoadError: null,
      lastSaveError: lastPgSaveError,
    };
  }
  if (!cfg.localDevStoreAllowed) {
    return {
      mode: cfg.isVercelRuntime ? 'VERCEL_MISSING_DATABASE_URL' : 'DATABASE_NOT_CONFIGURED',
      pgVersion: 0,
      pgVerified: false,
      lastLoadError: cfg.isVercelRuntime
        ? 'DATABASE_URL is missing on Vercel serverless runtime.'
        : 'DATABASE_URL is required in production. LOCAL_DEV_STORE is disabled.',
      lastSaveError: null,
    };
  }
  return {
    mode: 'LOCAL_DEV_STORE',
    pgVersion: 0,
    pgVerified: false,
    lastLoadError: null,
    lastSaveError: null,
  };
}

/**
 * Merges a concurrently-committed PostgreSQL state with an incoming serverless write so
 * organisations, users, cost centres, audit logs, and revoked session IDs created on
 * another instance are NEVER silently erased by a stale read-modify-write.
 */
export function mergeConcurrentErpStates(
  remote: ErpDatabaseState,
  incoming: ErpDatabaseState
): ErpDatabaseState {
  const mergeByKey = <T>(
    remoteArr: T[] | undefined,
    incomingArr: T[] | undefined,
    getKey: (item: T) => string,
    preferIncomingOnConflict = true
  ): T[] => {
    const map = new Map<string, T>();
    for (const item of remoteArr ?? []) {
      const k = getKey(item);
      if (k) map.set(k, item);
    }
    for (const item of incomingArr ?? []) {
      const k = getKey(item);
      if (!k) continue;
      if (!map.has(k) || preferIncomingOnConflict) {
        map.set(k, item);
      }
    }
    return Array.from(map.values());
  };

  const mergedOrganisations = mergeByKey(
    remote.organisations,
    incoming.organisations,
    (o) => String(o.organisation_id || '').trim().toUpperCase(),
    true
  );

  // Never drop an org's schemaConfig updates if incoming lacked them
  const remoteOrgMap = new Map(
    (remote.organisations ?? []).map((o) => [o.organisation_id.trim().toUpperCase(), o])
  );
  const finalOrganisations = mergedOrganisations.map((org) => {
    const remoteOrg = remoteOrgMap.get(org.organisation_id.trim().toUpperCase());
    if (!remoteOrg?.schemaConfig?.updatedAt) return org;
    if (!org.schemaConfig?.updatedAt) return { ...org, schemaConfig: remoteOrg.schemaConfig };
    const rMs = Date.parse(remoteOrg.schemaConfig.updatedAt);
    const iMs = Date.parse(org.schemaConfig.updatedAt);
    if (Number.isFinite(rMs) && Number.isFinite(iMs) && rMs > iMs) {
      return {
        ...org,
        industry: remoteOrg.industry,
        enabledModules: remoteOrg.enabledModules,
        schemaConfig: remoteOrg.schemaConfig,
      };
    }
    return org;
  });

  const mergedUsers = mergeByKey(remote.users, incoming.users, (u) => u.id, true);
  const mergedCostCenters = mergeByKey(remote.costCenters, incoming.costCenters, (c) => c.id, true);
  const mergedAuditLogs = mergeByKey(remote.auditLogs, incoming.auditLogs, (a) => a.id, false);
  const mergedRevoked = Array.from(
    new Set([...(incoming.revokedSessionIds ?? []), ...(remote.revokedSessionIds ?? [])])
  ).slice(0, 1000);

  const sessionMap = new Map<string, NonNullable<ErpDatabaseState['activeSessions']>[number]>();
  for (const s of remote.activeSessions ?? []) sessionMap.set(s.sid, s);
  for (const s of incoming.activeSessions ?? []) {
    const prev = sessionMap.get(s.sid);
    if (!prev) {
      sessionMap.set(s.sid, s);
      continue;
    }
    const revokedAt = prev.revokedAt || s.revokedAt;
    const prevActive = Date.parse(prev.lastActiveAt || prev.createdAt || '');
    const incActive = Date.parse(s.lastActiveAt || s.createdAt || '');
    const lastActiveAt =
      Number.isFinite(prevActive) && Number.isFinite(incActive)
        ? prevActive > incActive
          ? prev.lastActiveAt
          : s.lastActiveAt
        : s.lastActiveAt || prev.lastActiveAt;
    sessionMap.set(s.sid, { ...prev, ...s, lastActiveAt, ...(revokedAt ? { revokedAt } : {}) });
  }

  const mergedGuestDemoRequests = (() => {
    const map = new Map<string, NonNullable<ErpDatabaseState['guestDemoRequests']>[number]>();
    for (const r of remote.guestDemoRequests ?? []) {
      if (r?.id) map.set(r.id, r);
    }
    for (const inc of incoming.guestDemoRequests ?? []) {
      if (!inc?.id) continue;
      const prev = map.get(inc.id);
      if (!prev) {
        map.set(inc.id, inc);
        continue;
      }
      const pMs = Date.parse(prev.updatedAt || prev.requestedAt || '');
      const iMs = Date.parse(inc.updatedAt || inc.requestedAt || '');
      if (!Number.isFinite(pMs) || (Number.isFinite(iMs) && iMs >= pMs)) {
        map.set(inc.id, inc);
      }
    }
    return Array.from(map.values()).sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));
  })();

  const mergedIntegrationDelegations = (() => {
    const map = new Map<string, NonNullable<ErpDatabaseState['integrationDelegations']>[number]>();
    for (const d of remote.integrationDelegations ?? []) {
      if (d?.userId) map.set(`${d.organisation_id}:${d.userId}`, d);
    }
    for (const inc of incoming.integrationDelegations ?? []) {
      if (!inc?.userId) continue;
      const key = `${inc.organisation_id}:${inc.userId}`;
      const prev = map.get(key);
      if (!prev) {
        map.set(key, inc);
        continue;
      }
      const pMs = Date.parse(prev.updatedAt || '');
      const iMs = Date.parse(inc.updatedAt || '');
      if (!Number.isFinite(pMs) || (Number.isFinite(iMs) && iMs >= pMs)) {
        map.set(key, inc);
      }
    }
    return Array.from(map.values());
  })();

  return {
    ...incoming,
    organisations: finalOrganisations,
    users: mergedUsers,
    guestDemoRequests: mergedGuestDemoRequests,
    costCenters: mergedCostCenters,
    auditLogs: mergedAuditLogs,
    revokedSessionIds: mergedRevoked,
    activeSessions: Array.from(sessionMap.values()).slice(0, 200),
    integrationDelegations: mergedIntegrationDelegations,
    documentBlobs: {
      ...(remote.documentBlobs ?? {}),
      ...(incoming.documentBlobs ?? {}),
    },
    pricingState: (() => {
      const rem = remote.pricingState;
      const inc = incoming.pricingState;
      if (!rem) return inc ?? createDefaultPricingState();
      if (!inc) return rem;
      const rMs = Date.parse(rem.updatedAt || '');
      const iMs = Date.parse(inc.updatedAt || '');
      if (Number.isFinite(rMs) && Number.isFinite(iMs) && rMs > iMs) return rem;
      return inc;
    })(),
  };
}

export async function flushPendingPostgresWrites(): Promise<void> {
  if (pendingPgWrite) {
    await pendingPgWrite.catch(() => ({ ok: false }));
    pendingPgWrite = null;
  }
}

export async function flushPendingPostgresWritesChecked(): Promise<FlushPostgresResult> {
  if (!hasDurableBackendConfigured()) {
    await flushPendingPostgresWrites();
    return { ok: true, skipped: true };
  }
  const active = pendingPgWrite;
  if (!active) {
    if (lastPgSaveError) {
      return {
        ok: false,
        conflict: lastPgSaveConflict,
        code: lastPgSaveConflict ? 'STALE_VERSION_CONFLICT' : 'DB_WRITE_FAILED',
        error: lastPgSaveError,
      };
    }
    return { ok: true, version: lastPgVersion };
  }
  try {
    const result = await active;
    if (pendingPgWrite === active) {
      pendingPgWrite = null;
    }
    return result;
  } catch (err) {
    if (pendingPgWrite === active) {
      pendingPgWrite = null;
    }
    const msg = err instanceof Error ? err.message : 'Database write failed.';
    lastPgSaveError = msg;
    lastPgSaveConflict = false;
    return { ok: false, code: 'DB_WRITE_FAILED', error: msg };
  }
}

export function restoreCachedErpStore(prev: ErpDatabaseState): void {
  storeWriteSeq += 1;
  cachedDb = prev;
  cachedDbDir = getDataDir();
}

/**
 * Rolls back in-memory cache ONLY if no newer write has superseded `expectedSeq`.
 */
export function restoreCachedErpStoreIfUnchanged(
  prev: ErpDatabaseState,
  expectedSeq: number
): boolean {
  if (storeWriteSeq !== expectedSeq) {
    return false;
  }
  storeWriteSeq += 1;
  cachedDb = prev;
  cachedDbDir = getDataDir();
  return true;
}

/**
 * Reloads the latest state from the durable backend, applies `mutator`, and commits with an
 * explicit `expectedVersion` check. On `STALE_VERSION_CONFLICT`, reloads and re-applies cleanly
 * instead of blindly merging or silently dropping records.
 */
export async function runVersionedStoreMutation<T>(
  mutator: (
    current: ErpDatabaseState
  ) =>
    | { nextState: ErpDatabaseState; result: T }
    | Promise<{ nextState: ErpDatabaseState; result: T }>,
  options: { maxRetries?: number } = {}
): Promise<{ ok: true; version: number; state: ErpDatabaseState; result: T }> {
  const maxRetries = Math.max(1, Math.min(10, options.maxRetries ?? 5));
  await flushPendingPostgresWrites();

  let attempt = 0;
  while (attempt < maxRetries) {
    attempt += 1;
    let currentState = cachedDb;
    let expectedVersion = lastPgVersion;

    if (hasDurableBackendConfigured()) {
      const loaded = await loadFromActiveBackend('primary');
      if (loaded.status === 'ERROR') {
        throw new Error(loaded.error || 'Failed to load current ERP state before write.');
      }
      if (loaded.status === 'OK' && loaded.found) {
        currentState = loaded.payload;
        expectedVersion = loaded.version;
        cachedDb = loaded.payload;
        lastPgVersion = loaded.version;
        lastPgLoadError = null;
        lastPgHydrateAt = Date.now();
      } else {
        expectedVersion = 0;
      }
    }

    if (!currentState) {
      throw new Error('ERP Store not initialized');
    }

    const workingCopy = structuredClone(currentState);
    const { nextState, result } = await mutator(workingCopy);

    if (!hasDurableBackendConfigured()) {
      saveErpStore(nextState);
      return { ok: true, version: lastPgVersion, state: nextState, result };
    }

    const mySeq = ++storeWriteSeq;
    const saved = await saveToActiveBackend('primary', nextState, { expectedVersion });
    if (saved.ok === true) {
      lastPgVersion = saved.version;
      lastPgSaveError = null;
      lastPgSaveConflict = false;
      lastPgHydrateAt = Date.now();
      if (mySeq === storeWriteSeq) {
        cachedDb = saved.mergedPayload;
        cachedDbDir = getDataDir();
      }
      return { ok: true, version: saved.version, state: saved.mergedPayload, result };
    } else {
      const failed = saved as Extract<RuntimeStateSaveResult<ErpDatabaseState>, { ok: false }>;
      if (failed.conflict && attempt < maxRetries) {
        if (failed.currentPayload && typeof failed.currentVersion === 'number') {
          if (mySeq === storeWriteSeq) {
            cachedDb = failed.currentPayload;
          }
          lastPgVersion = failed.currentVersion;
        }
        continue;
      }

      lastPgSaveError = failed.error;
      lastPgSaveConflict = Boolean(failed.conflict);
      const err = new Error(failed.error || 'Database commit failed.') as Error & {
        code?: string;
        conflict?: boolean;
        currentVersion?: number;
      };
      err.code = failed.conflict ? 'STALE_VERSION_CONFLICT' : 'DB_WRITE_FAILED';
      err.conflict = Boolean(failed.conflict);
      err.currentVersion = failed.currentVersion;
      throw err;
    }
  }

  const conflictErr = new Error(
    `Concurrent update conflict persisted after ${maxRetries} retries. Please retry.`
  ) as Error & { code?: string; conflict?: boolean };
  conflictErr.code = 'STALE_VERSION_CONFLICT';
  conflictErr.conflict = true;
  throw conflictErr;
}

export async function refreshStoreFromPostgresIfStale(maxAgeMs = 2000, force = false): Promise<void> {
  const cfg = loadAndValidateEnv();
  if (!hasDurableBackendConfigured()) return;
  if (!force && Date.now() - lastPgHydrateAt < maxAgeMs && cachedDb) return;
  await flushPendingPostgresWrites();
  const seqBeforeLoad = storeWriteSeq;
  const result = await loadFromActiveBackend('primary');
  if (result.status === 'OK' && result.found) {
    const remote = result.payload;
    if (remote && Array.isArray(remote.users) && Array.isArray(remote.organisations)) {
      // Never replace a newer in-memory write that arrived while the read was in flight
      if (storeWriteSeq === seqBeforeLoad) {
        const baseState = cfg.localDevStoreAllowed ? createDemoSeedData() : createEmptyProductionState();
        cachedDb = { ...baseState, ...remote };
        cachedDbDir = getDataDir();
      }
      lastPgVersion = result.version;
      lastPgLoadError = null;
      lastPgHydrateAt = Date.now();
    }
  } else if (result.status === 'ERROR') {
    // Keep existing healthy cache untouched — NEVER reset to demo seed data on a transient DB error
    lastPgLoadError = result.error;
  }
}

export function generateCrypto8DigitCredential(): string {
  return String(crypto.randomInt(10000000, 100000000));
}

export function hashSecret(plain: string): string {
  const rounds = loadAndValidateEnv().isProduction ? 12 : 10;
  return bcrypt.hashSync(plain, rounds);
}

export function verifySecret(plain: string, hash: string): boolean {
  return bcrypt.compareSync(plain, hash);
}

// Atomic in-process login serialization mutex per user/identifier key
// prevents parallel login bursts from bypassing the 3-attempt / 3-hour lockout threshold.
const loginLocks = new Map<string, Promise<unknown>>();
export async function withLoginLock<T>(key: string, fn: () => Promise<T> | T): Promise<T> {
  const normalized = key.trim().toLowerCase() || 'global';
  const prev = loginLocks.get(normalized) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  loginLocks.set(normalized, prev.then(() => gate));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (loginLocks.get(normalized) === gate) {
      loginLocks.delete(normalized);
    }
  }
}

export function isPasswordExpired(user: ErpUser): boolean {
  if (user.isGuest || user.isSuperDeveloper) return false;
  if (user.mustChangePassword) return true;
  if (!user.passwordLastChangedAt) return true;
  const ts = Date.parse(user.passwordLastChangedAt);
  if (!Number.isFinite(ts)) return true;
  return Date.now() - ts > THIRTY_DAYS_MS;
}

export function sanitizeUserForClient(u: ErpUser): ErpUser {
  const { passwordHash: _omitted, ...safe } = u;
  if (u.isSuperDeveloper) {
    // CRITICAL PRIVACY RULE: Never expose Super-Super Developer Email ID or Mobile anywhere in client UI or APIs
    return {
      ...safe,
      email: undefined,
      mobile: undefined,
      passwordExpired: isPasswordExpired(u),
    };
  }
  return {
    ...safe,
    passwordExpired: isPasswordExpired(u),
  };
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

export function resetStoreCacheForTests(): void {
  cachedDb = null;
  cachedDbDir = null;
  pendingPgWrite = null;
  storeWriteSeq = 0;
  lastPgHydrateAt = 0;
  lastPgVersion = 0;
  lastPgLoadError = null;
  lastPgSaveError = null;
  lastPgSaveConflict = false;
  cachedSandboxDbs.clear();
}

export async function initializeErpStore(): Promise<ErpDatabaseState> {
  const activeDir = getDataDir();
  if (cachedDb && cachedDbDir === activeDir) return cachedDb;
  ensureStoreDir();
  const cfg = loadAndValidateEnv();
  const storePath = getStorePath();

  // Fail closed immediately if DATABASE_URL is set to an invalid or placeholder URI (e.g. host "base").
  // NEVER fall back to demo seed data, in-memory storage, or local JSON when DB config is broken.
  if (cfg.databaseUrlInvalid) {
    const diag = cfg.databaseUrlDiagnostics;
    const msg = `[FATAL DB CONFIG ERROR] DATABASE_URL is invalid (host=${diag.hostname || 'unparsed'}): ${diag.issues.join(' ')}`;
    lastPgLoadError = msg;
    throw new Error(msg);
  }

  // In production or Vercel, DATABASE_URL is strictly mandatory — NEVER activate LOCAL_DEV_STORE or demo seed data.
  if (!cfg.localDevStoreAllowed && !cfg.databaseUrl) {
    const msg =
      '[FATAL PRODUCTION DB ERROR] DATABASE_URL is required in production and Vercel environments. LOCAL_DEV_STORE and demo seed fallback are disabled.';
    lastPgLoadError = msg;
    throw new Error(msg);
  }

  let db: ErpDatabaseState | null = null;
  let loadedFromPostgres = false;
  let postgresTableEmpty = false;
  let postgresLoadFailed = false;
  if (cfg.databaseUrl) {
    // Execute a live SELECT 1 connectivity check before trusting PostgreSQL.
    const health = await checkPostgresHealth();
    if (!health.ok) {
      postgresLoadFailed = true;
      lastPgLoadError = health.error || 'PostgreSQL SELECT 1 health check failed.';
      if (!cfg.localDevStoreAllowed || cfg.strictProductionSecrets) {
        const msg = `[FATAL DB LOAD ERROR] Refusing to fall back to demo/local storage while PostgreSQL is unreachable: ${lastPgLoadError}`;
        if (health.diagnostic) {
          throw new PgDiagnosticError(msg, health.diagnostic);
        }
        throw new Error(msg);
      }
      console.error(
        `[Dharmendra ERP CRITICAL] PostgreSQL health check failed (${lastPgLoadError}). Refusing to overwrite database with seed data.`
      );
    } else {
      const pgResult = await loadRuntimeStateFromPostgresDetailed<ErpDatabaseState>('primary');
      if (pgResult.status === 'OK' && pgResult.found) {
        const remote = pgResult.payload;
        if (remote && Array.isArray(remote.users) && Array.isArray(remote.organisations)) {
          const baseState = cfg.localDevStoreAllowed ? createDemoSeedData() : createEmptyProductionState();
          db = {
            ...baseState,
            ...remote,
          };
          loadedFromPostgres = true;
          lastPgVersion = pgResult.version;
          lastPgLoadError = null;
          lastPgHydrateAt = Date.now();
        }
      } else if (pgResult.status === 'OK' && !pgResult.found) {
        postgresTableEmpty = true;
        lastPgLoadError = null;
      } else if (pgResult.status === 'ERROR') {
        postgresLoadFailed = true;
        lastPgLoadError = pgResult.error;
        // CRITICAL DATA-LOSS GUARD: NEVER overwrite PostgreSQL with demo seed data after a failed read!
        if (!cfg.localDevStoreAllowed || cfg.strictProductionSecrets) {
          const msg = `[FATAL DB LOAD ERROR] Refusing to fall back to demo/ephemeral data while PostgreSQL is unreachable: ${pgResult.error}`;
          if ('diagnostic' in pgResult && pgResult.diagnostic) {
            throw new PgDiagnosticError(msg, pgResult.diagnostic);
          }
          throw new Error(msg);
        }
        console.error(
          `[Dharmendra ERP CRITICAL] PostgreSQL read failed (${pgResult.error}). Refusing to overwrite database with seed data.`
        );
      }
    }
  }

  if (!cfg.localDevStoreAllowed) {
    // Production / Vercel: NEVER read local JSON files and NEVER inject ORG-DEMO demo data.
    if (!db) {
      db = createEmptyProductionState();
    }
  } else if (!db && fs.existsSync(storePath)) {
    try {
      const raw = fs.readFileSync(storePath, 'utf8');
      const parsed = JSON.parse(raw) as ErpDatabaseState;
      db = {
        ...createDemoSeedData(),
        ...parsed,
      };
    } catch {
      try {
        const backupPath = path.resolve(activeDir, `erp-store.corrupt.${Date.now()}.json`);
        fs.copyFileSync(storePath, backupPath);
      } catch {
        // Ignore backup error if file unreadable
      }
      db = createDemoSeedData();
    }
  } else if (!db) {
    db = createDemoSeedData();
  }

  // Only seed PostgreSQL when the table is CONFIRMED EMPTY (status: OK, found: false) — NEVER after a read error.
  // In production / Vercel, seeds an EMPTY schema with ZERO ORG-DEMO rows.
  if (cfg.databaseUrl && !loadedFromPostgres && postgresTableEmpty && !postgresLoadFailed) {
    const seedRes = await saveRuntimeStateToPostgresChecked('primary', db, {
      mergeFn: mergeConcurrentErpStates,
    });
    if (seedRes.ok) {
      db = seedRes.mergedPayload;
      lastPgVersion = seedRes.version;
      lastPgHydrateAt = Date.now();
    }
  }

  // NEVER seed insecure default passwords ('123') in ANY environment (dev or production).
  // Accounts without a passwordHash remain unusable until activated via a single-use hashed activation token.
  db.users = db.users.map((u) => {
    const mobileNormalized =
      u.mobile && !u.mobile.startsWith('+') ? `+91${u.mobile}` : u.mobile;
    const isConfiguredRoot =
      Boolean(cfg.superDevEmail) && u.email?.toLowerCase() === cfg.superDevEmail;
    if (u.id === 'usr-super-dev' || isConfiguredRoot) {
      return {
        ...u,
        email: cfg.superDevEmail || u.email,
        mobile: cfg.superDevMobile || u.mobile,
        roleTemplate: 'SUPER_SUPER_DEVELOPER',
        roleTitle: 'Super-Super Developer (Root)',
        isSuperAdmin: true,
        isSuperDeveloper: true,
        mustChangePassword: cfg.isProduction && !u.passwordHash ? true : Boolean(u.mustChangePassword),
        privileges: buildPrivilegesForRole('SUPER_SUPER_DEVELOPER'),
      };
    }
    return {
      ...u,
      mobile: mobileNormalized,
      passwordHash: u.passwordHash || undefined,
      mustChangePassword: u.passwordHash ? Boolean(u.mustChangePassword) : true,
      passwordLastChangedAt: u.passwordLastChangedAt || undefined,
      failedLoginAttempts: Number.isFinite(u.failedLoginAttempts) ? u.failedLoginAttempts : 0,
      lockedUntil: u.lockedUntil ?? null,
    };
  });

  if (!Array.isArray(db.passwordResetTickets)) {
    db.passwordResetTickets = [];
  }
  if (!Array.isArray(db.activationTokens)) {
    db.activationTokens = [];
  }
  if (!Array.isArray(db.trainingRecords)) {
    db.trainingRecords = [];
  }
  if (!db.roleMatrices || typeof db.roleMatrices !== 'object') {
    db.roleMatrices = {};
  }
  if (!Array.isArray(db.documents)) {
    db.documents = [];
  }
  if (!db.documentBlobs || typeof db.documentBlobs !== 'object' || Array.isArray(db.documentBlobs)) {
    db.documentBlobs = {};
  }
  if (!Array.isArray(db.documentAuditLogs)) {
    db.documentAuditLogs = [];
  }
  if (!Array.isArray(db.industryOpsRecords)) {
    db.industryOpsRecords = [];
  }
  if (!Array.isArray(db.storeTransfers)) {
    db.storeTransfers = [];
  }
  if (!Array.isArray(db.pmSchedules)) {
    db.pmSchedules = [];
  }
  if (!Array.isArray(db.calibrationRecords)) {
    db.calibrationRecords = [];
  }
  if (!Array.isArray(db.marketComplaints)) {
    db.marketComplaints = [];
  }
  if (!Array.isArray(db.labelTemplates)) {
    db.labelTemplates = [];
  }
  if (!Array.isArray(db.stockLedger)) {
    db.stockLedger = [];
  }
  if (!Array.isArray(db.importLogs)) {
    db.importLogs = [];
  }
  if (!Array.isArray(db.hrLetters)) {
    db.hrLetters = [];
  }
  if (!Array.isArray(db.employeeLedgers)) {
    db.employeeLedgers = [];
  }
  if (!Array.isArray(db.eLogEntries)) {
    db.eLogEntries = [];
  }
  const nowIso = new Date().toISOString();
  if ((!Array.isArray(db.eLogTemplates) || db.eLogTemplates.length === 0) && (db.organisations[0]?.organisation_id || cfg.localDevStoreAllowed)) {
    const seedOrg = db.organisations[0]?.organisation_id || 'ORG-DEMO';
    const defaultTemplates: ELogTemplate[] = [
      {
        id: 'elog-tpl-equip',
        organisation_id: seedOrg,
        templateCode: 'ELG-EQP-01',
        title: 'Equipment Usage Log',
        category: 'EQUIPMENT_USAGE',
        department: 'Production & Manufacturing',
        description: 'Track batch/product run, start/stop time, cleaning status, and operator observations.',
        active: true,
        createdByName: 'System Seed',
        createdAt: nowIso,
        fields: [
          { key: 'productBatch', label: 'Product / Batch No.', type: 'text', required: true },
          { key: 'startTime', label: 'Start Time', type: 'datetime', required: true },
          { key: 'stopTime', label: 'Stop Time', type: 'datetime', required: true },
          { key: 'prevCleaningVerified', label: 'Previous Cleaning Verified', type: 'boolean', required: true },
          { key: 'remarks', label: 'Run Observations / Remarks', type: 'text' },
        ],
      },
      {
        id: 'elog-tpl-clean',
        organisation_id: seedOrg,
        templateCode: 'ELG-CLN-02',
        title: 'Area Cleaning Log',
        category: 'AREA_CLEANING',
        department: 'Housekeeping & EHS',
        description: 'Record cleaning type, disinfectant used, concentration, and line readiness.',
        active: true,
        createdByName: 'System Seed',
        createdAt: nowIso,
        fields: [
          { key: 'cleaningType', label: 'Cleaning Type', type: 'select', options: ['Type A (Batch Change)', 'Type B (Product Change)', 'Routine Daily'], required: true },
          { key: 'disinfectant', label: 'Disinfectant / Agent Used', type: 'text', required: true },
          { key: 'concentration', label: 'Concentration', type: 'text', unit: '%' },
          { key: 'visuallyClean', label: 'Area Visually Clean & Dry', type: 'boolean', required: true },
        ],
      },
      {
        id: 'elog-tpl-bal',
        organisation_id: seedOrg,
        templateCode: 'ELG-BAL-03',
        title: 'Calibration / Balance Verification Log',
        category: 'CALIBRATION_BALANCE',
        department: 'Quality Control (QC)',
        description: 'Daily internal check weight verification with pass/fail status.',
        active: true,
        createdByName: 'System Seed',
        createdAt: nowIso,
        fields: [
          { key: 'stdWeight', label: 'Standard Weight Used', type: 'number', unit: 'g', required: true },
          { key: 'observedWeight', label: 'Observed Reading', type: 'number', unit: 'g', required: true },
          { key: 'levelBubbleOk', label: 'Spirit Level Centered', type: 'boolean', required: true },
          { key: 'status', label: 'Verification Status', type: 'select', options: ['PASS', 'FAIL'], required: true },
        ],
      },
      {
        id: 'elog-tpl-lc',
        organisation_id: seedOrg,
        templateCode: 'ELG-LC-04',
        title: 'Line Clearance Log',
        category: 'LINE_CLEARANCE',
        department: 'Quality Assurance (QA)',
        description: 'Pre-batch line clearance verification for absence of previous product, labels, and documents.',
        active: true,
        createdByName: 'System Seed',
        createdAt: nowIso,
        fields: [
          { key: 'nextBatch', label: 'Next Product / Batch No.', type: 'text', required: true },
          { key: 'prevRemoved', label: 'Previous Product & Labels Removed', type: 'boolean', required: true },
          { key: 'docsCleared', label: 'Previous BMR/Docs Cleared', type: 'boolean', required: true },
          { key: 'diffPressure', label: 'Differential Pressure', type: 'number', unit: 'Pa' },
        ],
      },
      {
        id: 'elog-tpl-trh',
        organisation_id: seedOrg,
        templateCode: 'ELG-TRH-05',
        title: 'Temperature / RH Log',
        category: 'TEMP_RH',
        department: 'Warehouse & Stores',
        description: 'Twice-daily temperature and relative humidity environmental monitoring log.',
        active: true,
        createdByName: 'System Seed',
        createdAt: nowIso,
        fields: [
          { key: 'shift', label: 'Shift / Slot', type: 'select', options: ['Morning (08:00)', 'Afternoon (14:00)', 'Night (22:00)'], required: true },
          { key: 'temperature', label: 'Temperature', type: 'number', unit: '°C', required: true },
          { key: 'humidity', label: 'Relative Humidity (RH)', type: 'number', unit: '%RH', required: true },
          { key: 'withinLimit', label: 'Within Specification Limit', type: 'boolean', required: true },
        ],
      },
    ];
    db.eLogTemplates = defaultTemplates;
  }

  // Ensure single permanent SUPER_SUPER_DEVELOPER account — never create duplicates.
  // Supports one-time env bootstrap via SUPER_DEV_BOOTSTRAP_PASSWORD (preferred) or SUPER_DEV_INITIAL_PASSWORD.
  const existingRootIdx = db.users.findIndex(
    (u) =>
      u.isSuperDeveloper ||
      u.roleTemplate === 'SUPER_SUPER_DEVELOPER' ||
      (cfg.superDevEmail && u.email?.toLowerCase() === cfg.superDevEmail)
  );
  const bootstrapEnvPwd = (
    process.env.SUPER_DEV_BOOTSTRAP_PASSWORD ??
    process.env.SUPER_DEV_INITIAL_PASSWORD ??
    ''
  ).trim();
  const currentSec = db.rootSecurityState ?? {
    bootstrapCompleted: false,
    mfaEnabled: false,
    recoveryCodes: [],
    recoveryTokens: [],
    passwordHistoryHashes: [],
    recoveryEmailVerified: false,
    recoveryMobileVerified: false,
    usedMfaChallengeIds: [],
  };

  if (existingRootIdx === -1 && cfg.superDevEmail) {
    const initialPwd = bootstrapEnvPwd || crypto.randomBytes(24).toString('base64url');
    const initialHash = hashSecret(initialPwd);
    const superDevUser: ErpUser = {
      id: 'usr-super-dev',
      organisation_id: db.organisations[0]?.organisation_id || (cfg.localDevStoreAllowed ? 'ORG-DEMO' : 'PLATFORM_ROOT'),
      name: 'Root Platform Developer',
      email: cfg.superDevEmail,
      mobile: cfg.superDevMobile || '',
      department: 'Executive Management',
      roleTitle: 'Super-Super Developer (Root)',
      roleTemplate: 'SUPER_SUPER_DEVELOPER',
      status: 'ACTIVE',
      isSuperAdmin: true,
      isSuperDeveloper: true,
      passwordHash: initialHash,
      mustChangePassword: true,
      passwordLastChangedAt: nowIso,
      failedLoginAttempts: 0,
      lockedUntil: null,
      privileges: buildPrivilegesForRole('SUPER_SUPER_DEVELOPER'),
      createdAt: nowIso,
    };
    db.users = [superDevUser, ...db.users];
    db.rootSecurityState = {
      ...currentSec,
      bootstrapCompleted: Boolean(bootstrapEnvPwd),
      bootstrapSource: bootstrapEnvPwd ? 'ENV_BOOTSTRAP' : undefined,
      bootstrapCompletedAt: bootstrapEnvPwd ? nowIso : undefined,
      passwordHistoryHashes: bootstrapEnvPwd ? [initialHash] : [],
      recoveryEmail: cfg.superDevEmail,
      recoveryEmailVerified: true,
      recoveryMobile: cfg.superDevMobile || undefined,
      recoveryMobileVerified: Boolean(cfg.superDevMobile),
    };
    db.auditLogs = [
      {
        id: makeId('aud'),
        organisation_id: superDevUser.organisation_id,
        userId: superDevUser.id,
        userName: superDevUser.name,
        userRole: superDevUser.roleTitle,
        timestamp: nowIso,
        module: 'Security Root',
        action: 'AUTOMATION',
        recordRef: 'ROOT_DEVELOPER',
        oldValue: 'Unseeded',
        newValue: bootstrapEnvPwd
          ? 'SUPER_SUPER_DEVELOPER initialized via one-time env bootstrap (password change enforced on first login)'
          : 'SUPER_SUPER_DEVELOPER initialized locked pending one-time bootstrap claim',
      },
      ...db.auditLogs,
    ];
  } else if (existingRootIdx !== -1 && !currentSec.bootstrapCompleted && bootstrapEnvPwd) {
    // One-time safe password reset on existing root account without creating a duplicate
    const existingRoot = db.users[existingRootIdx];
    const nextHash = hashSecret(bootstrapEnvPwd);
    db.users = db.users.map((u, idx) =>
      idx === existingRootIdx
        ? {
            ...u,
            email: cfg.superDevEmail || u.email,
            mobile: cfg.superDevMobile || u.mobile,
            status: 'ACTIVE',
            isSuperAdmin: true,
            isSuperDeveloper: true,
            roleTemplate: 'SUPER_SUPER_DEVELOPER',
            passwordHash: nextHash,
            mustChangePassword: true,
            passwordLastChangedAt: nowIso,
            failedLoginAttempts: 0,
            lockedUntil: null,
          }
        : u
    );
    db.rootSecurityState = {
      ...currentSec,
      bootstrapCompleted: true,
      bootstrapSource: 'ENV_BOOTSTRAP',
      bootstrapCompletedAt: nowIso,
      passwordHistoryHashes: [nextHash, ...(currentSec.passwordHistoryHashes ?? [])].slice(0, 5),
      recoveryEmail: currentSec.recoveryEmail || cfg.superDevEmail || existingRoot.email,
      recoveryEmailVerified: Boolean(currentSec.recoveryEmail || cfg.superDevEmail || existingRoot.email),
    };
    db.auditLogs = [
      {
        id: makeId('aud'),
        organisation_id: existingRoot.organisation_id,
        userId: existingRoot.id,
        userName: existingRoot.name,
        userRole: existingRoot.roleTitle,
        timestamp: nowIso,
        module: 'Security Root',
        action: 'AUTOMATION',
        recordRef: 'ROOT_DEVELOPER',
        oldValue: 'Bootstrap Pending',
        newValue: 'Existing SUPER_SUPER_DEVELOPER bootstrapped once via env credential (password rotation required)',
      },
      ...db.auditLogs,
    ];
  } else if (existingRootIdx === -1 && !cfg.isProduction) {
    console.info('[Dharmendra ERP] SUPER_DEV_EMAIL not configured; awaiting one-time root bootstrap claim via /api/root-auth/bootstrap-claim.');
  }

  // Redact any historical audit log lines that leaked root email/mobile
  db.auditLogs = db.auditLogs.map((log) => ({
    ...log,
    recordRef: cfg.superDevEmail && log.recordRef === cfg.superDevEmail ? 'ROOT_DEVELOPER' : log.recordRef,
    newValue:
      cfg.superDevMobile && log.newValue.includes(cfg.superDevMobile)
        ? 'SUPER_SUPER_DEVELOPER initialized'
        : log.newValue,
  }));

  cachedDb = db;
  saveErpStore(db);
  return db;
}

export function getErpStoreSync(): ErpDatabaseState {
  if (!cachedDb) {
    throw new Error('ERP Store not initialized');
  }
  return cachedDb;
}

export function saveErpStore(db: ErpDatabaseState): void {
  ensureStoreDir();
  const storePath = getStorePath();
  const backupPath = getBackupPath();
  const reqCtx = storeRequestAls.getStore();
  if (reqCtx && !reqCtx.didWrite) {
    reqCtx.preWriteSnapshot = cachedDb ? structuredClone(cachedDb) : null;
    reqCtx.preWriteSeq = storeWriteSeq;
    reqCtx.preWriteVersion = lastPgVersion;
  }
  const mySeq = ++storeWriteSeq;
  cachedDb = db;
  cachedDbDir = getDataDir();
  if (reqCtx) {
    reqCtx.didWrite = true;
    reqCtx.lastWriteSeq = mySeq;
  }
  const cfg = loadAndValidateEnv();
  // Persist local JSON ONLY in explicitly permitted local dev/test — NEVER in production or Vercel.
  if (cfg.localDevStoreAllowed) {
    try {
      if (fs.existsSync(storePath)) {
        const stat = fs.statSync(storePath);
        if (stat.size > 2) {
          const bakTmp = `${backupPath}.tmp`;
          fs.copyFileSync(storePath, bakTmp);
          fs.renameSync(bakTmp, backupPath);
        }
      }
      const tmpPath = `${storePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
      fs.renameSync(tmpPath, storePath);
    } catch {
      // Non-fatal on read-only local filesystems when Supabase PostgreSQL is configured
    }
  }

  if (hasDurableBackendConfigured()) {
    // NEVER queue a destructive blind overwrite while initial load failed on an unverified DB connection
    if (lastPgLoadError) {
      lastPgSaveError = lastPgLoadError;
      lastPgSaveConflict = false;
      const failedPromise = Promise.resolve<FlushPostgresResult>({
        ok: false,
        code: 'DB_LOAD_ERROR',
        error: lastPgLoadError,
      });
      pendingPgWrite = failedPromise;
      if (reqCtx) reqCtx.writePromise = failedPromise;
      return;
    }
    const snapshot = structuredClone(db);
    const prev = pendingPgWrite ?? Promise.resolve<FlushPostgresResult>({ ok: true, version: lastPgVersion });
    const nextWritePromise: Promise<FlushPostgresResult> = prev
      .catch(
        (err): FlushPostgresResult => ({
          ok: false,
          code: 'DB_WRITE_FAILED',
          error: err instanceof Error ? err.message : 'Previous queued database write failed.',
        })
      )
      .then(async (prevResult) => {
        // Carry forward the committed version from the preceding serialized in-process write
        const expectedVersion =
          prevResult.ok && typeof prevResult.version === 'number'
            ? prevResult.version
            : lastPgVersion;
        const res = await saveToActiveBackend('primary', snapshot, { expectedVersion });
        if (res.ok === true) {
          lastPgVersion = res.version;
          lastPgSaveError = null;
          lastPgSaveConflict = false;
          // CRITICAL: Never let an older finished save overwrite newer in-memory state
          if (mySeq === storeWriteSeq) {
            cachedDb = res.mergedPayload;
          }
          lastPgHydrateAt = Date.now();
          return { ok: true, version: res.version };
        } else {
          const failed = res as Extract<RuntimeStateSaveResult<ErpDatabaseState>, { ok: false }>;
          lastPgSaveError = failed.error || 'PostgreSQL write failed.';
          lastPgSaveConflict = Boolean(failed.conflict);
          if (failed.conflict && typeof failed.currentVersion === 'number') {
            lastPgVersion = failed.currentVersion;
          }
          return {
            ok: false,
            conflict: Boolean(failed.conflict),
            code: failed.conflict ? 'STALE_VERSION_CONFLICT' : 'DB_WRITE_FAILED',
            error: lastPgSaveError,
            currentVersion: failed.currentVersion,
          };
        }
      });
    pendingPgWrite = nextWritePromise;
    if (reqCtx) {
      reqCtx.writePromise = nextWritePromise;
    }
    lastPgHydrateAt = Date.now();
  }
}

export function getStoreBackupMeta(): {
  primaryExists: boolean;
  primarySizeBytes: number;
  primaryUpdatedAt: string | null;
  backupExists: boolean;
  backupSizeBytes: number;
  backupUpdatedAt: string | null;
} {
  const info = (filePath: string) => {
    try {
      if (!fs.existsSync(filePath)) return { exists: false, size: 0, updatedAt: null };
      const st = fs.statSync(filePath);
      return { exists: true, size: st.size, updatedAt: st.mtime.toISOString() };
    } catch {
      return { exists: false, size: 0, updatedAt: null };
    }
  };
  const p = info(getStorePath());
  const b = info(getBackupPath());
  return {
    primaryExists: p.exists,
    primarySizeBytes: p.size,
    primaryUpdatedAt: p.updatedAt,
    backupExists: b.exists,
    backupSizeBytes: b.size,
    backupUpdatedAt: b.updatedAt,
  };
}

// ---------------- Isolated Guest Sandbox Store (never touches live tenant data) ----------------
export function createSuiteRecordsForOrg(orgId: string): SuiteRecord[] {
  const nowIso = new Date().toISOString();
  const counters: Record<string, number> = {};
  return buildSampleSuiteSeeds(orgId).map(({ moduleKey, seed }, idx) => {
    const def = SUITE_MODULE_MAP[moduleKey];
    const nextNum = (counters[moduleKey] ?? 0) + 1;
    counters[moduleKey] = nextNum;
    const recordCode = `${def.codePrefix}-${String(nextNum).padStart(3, '0')}`;
    return {
      id: `suite-${orgId.toLowerCase().replace(/[^a-z0-9]/g, '')}-${moduleKey}-${idx + 1}`,
      organisation_id: orgId,
      moduleKey,
      recordCode,
      title: seed.title,
      ownerName: seed.ownerName,
      department: seed.department,
      status: seed.status,
      amount: seed.amount,
      quantity: seed.quantity,
      unit: seed.unit,
      dueDate: seed.dueDate,
      version: seed.version,
      legalHold: seed.legalHold,
      data: seed.data,
      createdByUserId: 'SYSTEM_SEED',
      createdByName: seed.ownerName,
      createdAt: nowIso,
    };
  });
}

function ensureArrayFields(db: ErpDatabaseState): ErpDatabaseState {
  const existingSuite = Array.isArray(db.suiteRecords) ? db.suiteRecords : [];
  const seededOrgs = new Set(existingSuite.map((r) => r.organisation_id));
  const extraSuite: SuiteRecord[] = [];
  for (const org of db.organisations ?? []) {
    if (!seededOrgs.has(org.organisation_id)) {
      extraSuite.push(...createSuiteRecordsForOrg(org.organisation_id));
    }
  }
  return {
    ...db,
    guestDemoRequests: Array.isArray(db.guestDemoRequests) ? db.guestDemoRequests : [],
    pricingState: (() => {
      const def = createDefaultPricingState();
      if (!db.pricingState || typeof db.pricingState !== 'object') return def;
      return {
        ...def,
        ...db.pricingState,
        plans: Array.isArray(db.pricingState.plans) ? db.pricingState.plans : def.plans,
        modulePrices: Array.isArray(db.pricingState.modulePrices) ? db.pricingState.modulePrices : def.modulePrices,
        serviceCharges: Array.isArray(db.pricingState.serviceCharges) ? db.pricingState.serviceCharges : def.serviceCharges,
        coupons: Array.isArray(db.pricingState.coupons) ? db.pricingState.coupons : def.coupons,
        orgOverrides: Array.isArray(db.pricingState.orgOverrides) ? db.pricingState.orgOverrides : def.orgOverrides,
        subscriptions: Array.isArray(db.pricingState.subscriptions) ? db.pricingState.subscriptions : def.subscriptions,
        payments: Array.isArray(db.pricingState.payments) ? db.pricingState.payments : def.payments,
        inquiries: Array.isArray(db.pricingState.inquiries) ? db.pricingState.inquiries : def.inquiries,
        policies: db.pricingState.policies && typeof db.pricingState.policies === 'object'
          ? { ...def.policies, ...db.pricingState.policies }
          : def.policies,
      };
    })(),
    integrationDelegations: Array.isArray(db.integrationDelegations) ? db.integrationDelegations : [],
    passwordResetTickets: Array.isArray(db.passwordResetTickets) ? db.passwordResetTickets : [],
    trainingRecords: Array.isArray(db.trainingRecords) ? db.trainingRecords : [],
    roleMatrices: db.roleMatrices && typeof db.roleMatrices === 'object' ? db.roleMatrices : {},
    documents: Array.isArray(db.documents) ? db.documents : [],
    documentBlobs:
      db.documentBlobs && typeof db.documentBlobs === 'object' && !Array.isArray(db.documentBlobs)
        ? db.documentBlobs
        : {},
    documentAuditLogs: Array.isArray(db.documentAuditLogs) ? db.documentAuditLogs : [],
    industryOpsRecords: Array.isArray(db.industryOpsRecords) ? db.industryOpsRecords : [],
    storeTransfers: Array.isArray(db.storeTransfers) ? db.storeTransfers : [],
    pmSchedules: Array.isArray(db.pmSchedules) ? db.pmSchedules : [],
    calibrationRecords: Array.isArray(db.calibrationRecords) ? db.calibrationRecords : [],
    marketComplaints: Array.isArray(db.marketComplaints) ? db.marketComplaints : [],
    suiteRecords: extraSuite.length > 0 ? [...existingSuite, ...extraSuite] : existingSuite,
    importLogs: Array.isArray(db.importLogs) ? db.importLogs : [],
    hrLetters: Array.isArray(db.hrLetters) ? db.hrLetters : [],
    labelTemplates: Array.isArray(db.labelTemplates) ? db.labelTemplates : [],
    stockLedger: Array.isArray(db.stockLedger) ? db.stockLedger : [],
    obycAccountRules: (() => {
      const existingObyc = Array.isArray(db.obycAccountRules) ? db.obycAccountRules : [];
      const seededObycOrgs = new Set(existingObyc.map((r) => r.organisation_id));
      const added = (db.organisations ?? [])
        .filter((o) => !seededObycOrgs.has(o.organisation_id))
        .flatMap((o) => buildDefaultObycRules(o.organisation_id));
      return added.length > 0 ? [...existingObyc, ...added] : existingObyc;
    })(),
    materialDocuments: Array.isArray(db.materialDocuments) ? db.materialDocuments : [],
    poHistory: Array.isArray(db.poHistory) ? db.poHistory : [],
    vendorPayments: Array.isArray(db.vendorPayments) ? db.vendorPayments : [],
    p2pDocumentLinks: Array.isArray(db.p2pDocumentLinks) ? db.p2pDocumentLinks : [],
    wmStorageTypes: (() => {
      const existing = Array.isArray(db.wmStorageTypes) ? db.wmStorageTypes : [];
      const seededOrgs = new Set(existing.map((r) => r.organisation_id));
      const added = (db.organisations ?? [])
        .filter((o) => !seededOrgs.has(o.organisation_id))
        .flatMap((o) => buildDefaultWmStorageTypes(o.organisation_id));
      return added.length > 0 ? [...existing, ...added] : existing;
    })(),
    wmBins: (() => {
      const existing = Array.isArray(db.wmBins) ? db.wmBins : [];
      const seededOrgs = new Set(existing.map((r) => r.organisation_id));
      const added = (db.organisations ?? [])
        .filter((o) => !seededOrgs.has(o.organisation_id))
        .flatMap((o) => buildDefaultWmBins(o.organisation_id));
      return added.length > 0 ? [...existing, ...added] : existing;
    })(),
    storageUnits: Array.isArray(db.storageUnits) ? db.storageUnits : [],
    warehouseTasks: Array.isArray(db.warehouseTasks) ? db.warehouseTasks : [],
    dispensingBooths: (() => {
      const existing = Array.isArray(db.dispensingBooths) ? db.dispensingBooths : [];
      const seededOrgs = new Set(existing.map((r) => r.organisation_id));
      const added = (db.organisations ?? [])
        .filter((o) => !seededOrgs.has(o.organisation_id))
        .flatMap((o) => buildDefaultDispensingBooths(o.organisation_id));
      return added.length > 0 ? [...existing, ...added] : existing;
    })(),
    boothLineClearances: Array.isArray(db.boothLineClearances) ? db.boothLineClearances : [],
    partialDrumRecords: Array.isArray(db.partialDrumRecords) ? db.partialDrumRecords : [],
    tempRhLogs: Array.isArray(db.tempRhLogs) ? db.tempRhLogs : [],
    batchRecalls: Array.isArray(db.batchRecalls) ? db.batchRecalls : [],
    electronicSignatures: Array.isArray(db.electronicSignatures) ? db.electronicSignatures : [],
    wmExceptions: Array.isArray(db.wmExceptions) ? db.wmExceptions : [],
    ppWorkCenters: (() => {
      const existing = Array.isArray(db.ppWorkCenters) ? db.ppWorkCenters : [];
      const seededOrgs = new Set(existing.map((r) => r.organisation_id));
      const added = (db.organisations ?? [])
        .filter((o) => !seededOrgs.has(o.organisation_id))
        .flatMap((o) => buildDefaultPpWorkCenters(o.organisation_id));
      return added.length > 0 ? [...existing, ...added] : existing;
    })(),
    ppMasterRecipes: Array.isArray(db.ppMasterRecipes) ? db.ppMasterRecipes : [],
    ppProductionVersions: Array.isArray(db.ppProductionVersions) ? db.ppProductionVersions : [],
    ppPlannedOrders: Array.isArray(db.ppPlannedOrders) ? db.ppPlannedOrders : [],
    ppMrns: Array.isArray(db.ppMrns) ? db.ppMrns : [],
    ppPhaseConfirmations: Array.isArray(db.ppPhaseConfirmations) ? db.ppPhaseConfirmations : [],
    ppIpqcChecks: Array.isArray(db.ppIpqcChecks) ? db.ppIpqcChecks : [],
    ppFgHandovers: Array.isArray(db.ppFgHandovers) ? db.ppFgHandovers : [],
    ppOrderCostings: Array.isArray(db.ppOrderCostings) ? db.ppOrderCostings : [],
    ppDeviations: Array.isArray(db.ppDeviations) ? db.ppDeviations : [],
    sdEnterpriseAreas: (() => {
      const existing = Array.isArray(db.sdEnterpriseAreas) ? db.sdEnterpriseAreas : [];
      const seededOrgs = new Set(existing.map((r) => r.organisation_id));
      const added = (db.organisations ?? [])
        .filter((o) => !seededOrgs.has(o.organisation_id))
        .flatMap((o) => buildDefaultSdEnterpriseAreas(o.organisation_id));
      return added.length > 0 ? [...existing, ...added] : existing;
    })(),
    sdPricingConditions: Array.isArray(db.sdPricingConditions) ? db.sdPricingConditions : [],
    sdInquiries: Array.isArray(db.sdInquiries) ? db.sdInquiries : [],
    sdContracts: Array.isArray(db.sdContracts) ? db.sdContracts : [],
    sdDeliveries: Array.isArray(db.sdDeliveries) ? db.sdDeliveries : [],
    sdCustomerPayments: Array.isArray(db.sdCustomerPayments) ? db.sdCustomerPayments : [],
    sdReturnOrders: Array.isArray(db.sdReturnOrders) ? db.sdReturnOrders : [],
    sdExportDocs: Array.isArray(db.sdExportDocs) ? db.sdExportDocs : [],
    sdGstEinvoiceLogs: Array.isArray(db.sdGstEinvoiceLogs) ? db.sdGstEinvoiceLogs : [],
    sdCreditReleases: Array.isArray(db.sdCreditReleases) ? db.sdCreditReleases : [],
    tenantNumberSequences: Array.isArray(db.tenantNumberSequences) ? db.tenantNumberSequences : [],
    integrationOutbox: Array.isArray(db.integrationOutbox) ? db.integrationOutbox : [],
    foundationApprovals: Array.isArray(db.foundationApprovals) ? db.foundationApprovals : [],
    foundationConfigs: Array.isArray(db.foundationConfigs) ? db.foundationConfigs : [],
    rootSecurityEvents: Array.isArray(db.rootSecurityEvents) ? db.rootSecurityEvents : [],
    rootSecurityState: db.rootSecurityState && typeof db.rootSecurityState === 'object' ? db.rootSecurityState : undefined,
  };
}

function getSandboxStorePath(industryKey: DemoIndustryKey): string {
  return industryKey === 'PHARMA'
    ? getDefaultSandboxStorePath()
    : path.resolve(getDataDir(), `guest-sandbox-${industryKey.toLowerCase()}.json`);
}

export function getSandboxStoreSync(industryKey: DemoIndustryKey = 'PHARMA'): ErpDatabaseState {
  const existing = cachedSandboxDbs.get(industryKey);
  if (existing) return existing;
  ensureStoreDir();
  const filePath = getSandboxStorePath(industryKey);
  if (fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as ErpDatabaseState;
      const hydrated = ensureArrayFields({ ...buildDemoIndustryState(industryKey), ...parsed });
      cachedSandboxDbs.set(industryKey, hydrated);
      return hydrated;
    } catch {
      // Rebuild cleanly on corrupt sandbox file
    }
  }
  const fresh = ensureArrayFields(buildDemoIndustryState(industryKey));
  saveSandboxStore(fresh, industryKey);
  return fresh;
}

export function saveSandboxStore(db: ErpDatabaseState, industryKey: DemoIndustryKey = 'PHARMA'): void {
  ensureStoreDir();
  cachedSandboxDbs.set(industryKey, db);
  const filePath = getSandboxStorePath(industryKey);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function resetSandboxStore(industryKey: DemoIndustryKey = 'PHARMA'): ErpDatabaseState {
  const fresh = ensureArrayFields(buildDemoIndustryState(industryKey));
  saveSandboxStore(fresh, industryKey);
  return fresh;
}

export function buildGuestSandboxUser(
  role: GuestSandboxRole = 'OFFICER',
  orgId: string = 'ORG-DEMO'
): ErpUser {
  const buildMatrix = (
    allowAdd: boolean,
    allowEdit: boolean,
    allowApprove: boolean,
  ): UserPrivilegeMatrix => {
    const m = {} as UserPrivilegeMatrix;
    for (const mod of ALL_MODULES) {
      if (mod.key === 'purge' || mod.key === 'admin') {
        m[mod.key] = { view: false, add: false, edit: false, delete: false, approve: false };
      } else if (mod.key === 'my_rights' || mod.key === 'dashboard' || mod.key === 'e2e') {
        m[mod.key] = { view: true, add: false, edit: false, delete: false, approve: false };
      } else {
        m[mod.key] = {
          view: true,
          add: allowAdd,
          edit: allowEdit,
          delete: false,
          approve: allowApprove,
        };
      }
    }
    return m;
  };

  const config: Record<
    GuestSandboxRole,
    { id: string; name: string; roleTitle: string; dept: string; privileges: UserPrivilegeMatrix }
  > = {
    VIEWER: {
      id: 'GUEST_VIEWER_DEMO',
      name: 'Guest Viewer (Demo)',
      roleTitle: 'Guest View-Only (Sandbox)',
      dept: 'Demo Sandbox',
      privileges: buildMatrix(false, false, false),
    },
    OFFICER: {
      id: 'GUEST_OFFICER_DEMO',
      name: 'Guest Officer (Maker)',
      roleTitle: 'Sandbox Officer (Maker)',
      dept: 'Operations Sandbox',
      privileges: buildMatrix(true, true, false),
    },
    SUPERVISOR: {
      id: 'GUEST_SUPERVISOR_DEMO',
      name: 'Guest Supervisor (Checker)',
      roleTitle: 'Sandbox Supervisor (Checker)',
      dept: 'Operations Sandbox',
      privileges: buildMatrix(false, true, true),
    },
    MANAGER: {
      id: 'GUEST_MANAGER_DEMO',
      name: 'Guest Manager (Approver)',
      roleTitle: 'Sandbox Manager (Approver)',
      dept: 'Management Sandbox',
      privileges: buildMatrix(true, true, true),
    },
  };

  const selected = config[role] ?? config.OFFICER;
  return {
    id: selected.id,
    organisation_id: orgId,
    name: selected.name,
    department: selected.dept,
    roleTitle: selected.roleTitle,
    roleTemplate: 'GUEST_VIEWER',
    status: 'ACTIVE',
    isGuest: true,
    mustChangePassword: false,
    privileges: selected.privileges,
    createdAt: new Date().toISOString(),
  };
}

export function isUserLockedOut(user: ErpUser): { locked: boolean; remainingMs: number; lockedUntil: string | null } {
  if (user.isGuest || !user.lockedUntil) {
    return { locked: false, remainingMs: 0, lockedUntil: null };
  }
  const untilMs = Date.parse(user.lockedUntil);
  if (!Number.isFinite(untilMs)) {
    return { locked: false, remainingMs: 0, lockedUntil: null };
  }
  const remainingMs = untilMs - Date.now();
  if (remainingMs <= 0) {
    return { locked: false, remainingMs: 0, lockedUntil: null };
  }
  return { locked: true, remainingMs, lockedUntil: user.lockedUntil };
}

export function formatRemainingLockout(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

// HMAC-SHA256 Session Token Signing with Key Version Rotation & Server-Side Revocation
export const SESSION_COOKIE_NAME = 'dh_erp_session';

export interface SessionClaims {
  sid: string;
  kv?: string;
  uid: string;
  orgId: string;
  isGuest?: boolean;
  guestRole?: GuestSandboxRole;
  guestIndustry?: DemoIndustryKey;
  guestRequestId?: string;
  isSuperDeveloper?: boolean;
  iat: number;
  exp: number;
}

export function signSessionToken(claims: Omit<SessionClaims, 'iat' | 'exp' | 'sid' | 'kv'> & { sid?: string }): string {
  const cfg = loadAndValidateEnv();
  const payload: SessionClaims = {
    ...claims,
    sid: claims.sid || `sid-${crypto.randomUUID()}`,
    kv: cfg.sessionKeyVersion,
    iat: Date.now(),
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', cfg.sessionSecret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function isSessionRevoked(sid: string | undefined): boolean {
  if (!sid || !cachedDb) return false;
  return Boolean(cachedDb.revokedSessionIds?.includes(sid));
}

export type SessionFailureReason = 'MALFORMED' | 'SIGNATURE_INVALID' | 'EXPIRED' | 'REVOKED';

export type SessionVerificationResult =
  | { valid: true; claims: SessionClaims }
  | { valid: false; reason: SessionFailureReason; tokenKv?: string };

export function verifySessionTokenDetailed(token: string): SessionVerificationResult {
  let tokenKv: string | undefined;
  try {
    const cfg = loadAndValidateEnv();
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return { valid: false, reason: 'MALFORMED' };
    }
    const [encoded, sig] = parts;
    // Extract non-secret key version label strictly for diagnostics after format check
    try {
      const headerPreview = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as { kv?: unknown };
      if (typeof headerPreview?.kv === 'string' && /^[a-zA-Z0-9._-]{1,24}$/.test(headerPreview.kv)) {
        tokenKv = headerPreview.kv;
      }
    } catch {
      return { valid: false, reason: 'MALFORMED' };
    }

    const secrets = [cfg.sessionSecret, ...cfg.previousSessionSecrets];
    const sigBuf = Buffer.from(sig);
    let verified = false;
    for (const secret of secrets) {
      const expected = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
      const expBuf = Buffer.from(expected);
      if (sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf)) {
        verified = true;
        break;
      }
    }
    if (!verified) {
      return { valid: false, reason: 'SIGNATURE_INVALID', tokenKv };
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionClaims;
    if (!parsed.uid || typeof parsed.exp !== 'number' || !Number.isFinite(parsed.exp)) {
      return { valid: false, reason: 'MALFORMED', tokenKv };
    }
    if (Date.now() > parsed.exp) {
      return { valid: false, reason: 'EXPIRED', tokenKv };
    }
    if (parsed.sid && isSessionRevoked(parsed.sid)) {
      return { valid: false, reason: 'REVOKED', tokenKv };
    }
    return { valid: true, claims: parsed };
  } catch {
    return { valid: false, reason: 'MALFORMED', tokenKv };
  }
}

export function verifySessionToken(token: string): SessionClaims | null {
  const res = verifySessionTokenDetailed(token);
  return res.valid ? res.claims : null;
}

export function parseCookiesHeader(rawCookie: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!rawCookie) return out;
  for (const pair of rawCookie.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function buildSessionCookieHeader(token: string, maxAgeSeconds = 12 * 60 * 60): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

export function buildClearSessionCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
}

export function isSuperSuperAdmin(user?: ErpUser | null): boolean {
  return Boolean(
    user &&
      user.status === 'ACTIVE' &&
      !user.isGuest &&
      user.isSuperDeveloper &&
      user.roleTemplate === 'SUPER_SUPER_DEVELOPER'
  );
}

/** Matches either Super-Super Admin (Root Developer) or active Tenant Super Admin. */
export function isSuperAdminOrRoot(user?: ErpUser | null): boolean {
  if (isSuperSuperAdmin(user)) return true;
  return Boolean(
    user &&
      user.status === 'ACTIVE' &&
      !user.isGuest &&
      (user.isSuperAdmin || user.roleTemplate === 'SUPER_ADMIN')
  );
}

export function checkGranularPrivilege(
  user: ErpUser,
  query: GranularPermissionQuery,
  action: GranularAction
): boolean {
  return resolveGranularPermission(user, query, action).allowed;
}

export function checkUserPrivilege(
  user: ErpUser,
  module: ModuleKey,
  action: ActionPrivilege | GranularAction
): boolean {
  if (user.status !== 'ACTIVE') return false;
  if (isSuperSuperAdmin(user) || resolveRoleLevel(user) === 'L13_SUPER_SUPER_ADMIN') {
    return true;
  }
  const rbacModuleId = mapModuleKeyToRbacId(module);
  if (module === 'purge' || module === 'root_control' || rbacModuleId === 'PLATFORM_SYSTEM') {
    return false;
  }
  // Respect explicit Level-1 granular override when configured by Super-Super Admin
  const l1Override = user.granularPrivileges?.[module]?.[action];
  if (typeof l1Override === 'boolean') {
    if (action === 'delete' && module === 'admin') return false;
    return l1Override;
  }
  if (user.isGuest || user.roleTemplate === 'GUEST_VIEWER') {
    if (module === 'admin') return false;
    if (action === 'delete') return false;
    if (action === 'print') {
      const pFlag = user.privileges[module]?.print;
      return typeof pFlag === 'boolean' ? pFlag : Boolean(user.privileges[module]?.view);
    }
    return Boolean(user.privileges[module]?.[action]);
  }
  if (user.isSuperAdmin || user.roleTemplate === 'SUPER_ADMIN') {
    // Org Admins have full access except permanent tenant purge (root-only).
    // Delete is allowed strictly only when explicitly enabled on their matrix or false by default for lifetime safety.
    if (action === 'delete') return Boolean(user.privileges[module]?.delete);
    if (action === 'print' && typeof user.privileges[module]?.print === 'boolean') {
      return Boolean(user.privileges[module]?.print);
    }
    return true;
  }
  if (module === 'my_rights') {
    return action === 'view' || action === 'print';
  }
  if (module === 'admin') {
    if (user.roleTemplate === 'AUDITOR_QA' && (action === 'view' || action === 'print')) {
      const canViewAdmin = Boolean(user.privileges.admin?.view);
      return action === 'view'
        ? canViewAdmin
        : typeof user.privileges.admin?.print === 'boolean'
          ? Boolean(user.privileges.admin?.print)
          : canViewAdmin;
    }
    return false;
  }
  const matrixEntry = user.privileges[module];
  if (action === 'print') {
    if (matrixEntry && typeof matrixEntry.print === 'boolean') {
      return matrixEntry.print;
    }
    return Boolean(matrixEntry?.view);
  }
  if (matrixEntry && typeof matrixEntry[action] === 'boolean') {
    return matrixEntry[action];
  }
  return hasRbacPermission(user, module, action);
}

export { sanitizeGranularOverrides };

export function filterWorkspacePayloadByRbac(
  db: ErpDatabaseState,
  user: ErpUser,
  effectiveOrgId: string
) {
  const unrestrictedRoot = isSuperSuperAdmin(user);
  const allOrgsScope = unrestrictedRoot && effectiveOrgId === '__ALL__';
  const canView = (m: ModuleKey) => (unrestrictedRoot ? true : checkUserPrivilege(user, m, 'view'));
  const orgMatches = <T extends { organisation_id: string }>(arr: T[] | undefined): T[] =>
    allOrgsScope
      ? [...(arr ?? [])]
      : (arr ?? []).filter((item) => item.organisation_id === effectiveOrgId);

  // Zero Cross-User Visibility: ONLY Super Admin or Super-Super Developer receives orgUsers
  // Never expose SUPER_SUPER_DEVELOPER identity inside any tenant directory
  const canSeeOrgDirectory =
    user.status === 'ACTIVE' &&
    !user.isGuest &&
    (unrestrictedRoot || user.isSuperAdmin || user.roleTemplate === 'SUPER_ADMIN');

  const safeUsers = canSeeOrgDirectory
    ? db.users
        .filter((u) => !u.isSuperDeveloper && (allOrgsScope || u.organisation_id === effectiveOrgId))
        .map(sanitizeUserForClient)
    : [];

  const hideSensitiveCompensation = Boolean(user.isGuest || user.roleTemplate === 'GUEST_VIEWER');

  const canSeeResetTickets =
    user.status === 'ACTIVE' &&
    !user.isGuest &&
    (unrestrictedRoot ||
      user.isSuperAdmin ||
      user.roleTemplate === 'SUPER_ADMIN' ||
      user.roleTemplate === 'DEPARTMENT_MANAGER');

  const safeResetTickets = canSeeResetTickets
    ? (db.passwordResetTickets ?? [])
        .filter((t) => {
          if (!allOrgsScope && t.organisation_id !== effectiveOrgId) return false;
          if (unrestrictedRoot || user.isSuperAdmin || user.roleTemplate === 'SUPER_ADMIN') return true;
          return t.department === user.department;
        })
        .map(({ newPasswordHash: _omitted, ...safeTicket }) => safeTicket)
    : [];

  return {
    organisations: unrestrictedRoot
      ? db.organisations
      : db.organisations.filter((o) => o.organisation_id === effectiveOrgId),
    orgUsers: safeUsers,
    passwordResetTickets: safeResetTickets,
    auditLogs: canView('admin') || user.roleTemplate === 'AUDITOR_QA' ? orgMatches(db.auditLogs) : [],
    vendors: canView('mm') ? orgMatches(db.vendors) : [],
    purchaseRequisitions: canView('mm') ? orgMatches(db.purchaseRequisitions) : [],
    rfqs: canView('mm') ? orgMatches(db.rfqs) : [],
    purchaseOrders: canView('mm') || canView('wm') || canView('dashboard') ? orgMatches(db.purchaseOrders) : [],
    stockBatches: canView('wm') || canView('pp') || canView('sd') || canView('dashboard') ? orgMatches(db.stockBatches) : [],
    grns: canView('wm') ? orgMatches(db.grns) : [],
    dispensings: canView('wm') ? orgMatches(db.dispensings) : [],
    stockLedger:
      canView('admin') || canView('wm') || canView('pp') || canView('pm') || canView('qm')
        ? orgMatches(db.stockLedger)
        : [],
    stockCounts: canView('wm') ? orgMatches(db.stockCounts) : [],
    boms: canView('pp') || canView('wm') ? orgMatches(db.boms) : [],
    productionOrders: canView('pp') || canView('wm') || canView('dashboard') ? orgMatches(db.productionOrders) : [],
    bmrs: canView('pp') || canView('dashboard') ? orgMatches(db.bmrs) : [],
    bprs: canView('pp') ? orgMatches(db.bprs) : [],
    campaigns: canView('sd') ? orgMatches(db.campaigns) : [],
    customers: canView('sd') ? orgMatches(db.customers) : [],
    quotations: canView('sd') ? orgMatches(db.quotations) : [],
    salesOrders: canView('sd') ? orgMatches(db.salesOrders) : [],
    dispatches: canView('sd') ? orgMatches(db.dispatches) : [],
    transportShipments: canView('sd') ? orgMatches(db.transportShipments) : [],
    serviceTickets: canView('sd') ? orgMatches(db.serviceTickets) : [],
    glEntries: canView('fi') ? orgMatches(db.glEntries) : [],
    apInvoices: canView('fi') ? orgMatches(db.apInvoices) : [],
    arInvoices: canView('fi') || canView('dashboard') ? orgMatches(db.arInvoices) : [],
    fixedAssets: canView('fi') ? orgMatches(db.fixedAssets) : [],
    taxEntries: canView('fi') ? orgMatches(db.taxEntries) : [],
    bankAccounts: canView('fi') ? orgMatches(db.bankAccounts) : [],
    treasuryTransfers: canView('fi') ? orgMatches(db.treasuryTransfers) : [],
    costCenters: canView('co') || canView('ps') || canView('plm') || canView('dashboard') ? orgMatches(db.costCenters) : [],
    profitCenters: canView('co') || canView('fi') ? orgMatches(db.profitCenters) : [],
    internalOrders: canView('co') || canView('fi') ? orgMatches(db.internalOrders) : [],
    qcLots: canView('qm') ? orgMatches(db.qcLots) : [],
    sops: canView('qm') || canView('training') ? orgMatches(db.sops) : [],
    deviations: canView('qm') ? orgMatches(db.deviations) : [],
    capas: canView('qm') ? orgMatches(db.capas) : [],
    changeControls: canView('qm') ? orgMatches(db.changeControls) : [],
    equipment: canView('pm') || canView('pp') ? orgMatches(db.equipment) : [],
    utilityLogs: canView('pm') ? orgMatches(db.utilityLogs) : [],
    breakdownTickets: canView('pm') || canView('dashboard') ? orgMatches(db.breakdownTickets) : [],
    plmFormulas: canView('plm') ? orgMatches(db.plmFormulas) : [],
    plmTrials: canView('plm') ? orgMatches(db.plmTrials) : [],
    stabilityStudies: canView('plm') ? orgMatches(db.stabilityStudies) : [],
    capexProjects: canView('ps') ? orgMatches(db.capexProjects) : [],
    wbsTasks: canView('ps') ? orgMatches(db.wbsTasks) : [],
    visitorPasses: canView('gate') ? orgMatches(db.visitorPasses) : [],
    vehicleLogs: canView('gate') ? orgMatches(db.vehicleLogs) : [],
    materialGatePasses: canView('gate') ? orgMatches(db.materialGatePasses) : [],
    employees: canView('hcm') || canView('payroll')
      ? orgMatches(db.employees).map((e) =>
          hideSensitiveCompensation
            ? { ...e, email: 'redacted@demo', basicSalary: 0, hra: 0, allowances: 0, taxDeduction: 0 }
            : e
        )
      : [],
    attendanceLogs: canView('hcm') || canView('payroll') ? orgMatches(db.attendanceLogs) : [],
    leaveRequests: canView('hcm') || canView('payroll') ? orgMatches(db.leaveRequests) : [],
    jobRequisitions: canView('hcm') ? orgMatches(db.jobRequisitions) : [],
    lmsCourses: canView('hcm') ? orgMatches(db.lmsCourses) : [],
    payrollRuns: hideSensitiveCompensation ? [] : canView('payroll') || canView('dashboard') ? orgMatches(db.payrollRuns) : [],
    payslips: hideSensitiveCompensation ? [] : canView('payroll') ? orgMatches(db.payslips) : [],
    exitClearances: hideSensitiveCompensation ? [] : canView('hcm') ? orgMatches(db.exitClearances) : [],
    trainingRecords: canView('training') || canView('hcm') || canView('qm') || canView('dashboard')
      ? orgMatches(db.trainingRecords)
      : [],
    industryOpsRecords: canView('industry_ops') || canView('dashboard')
      ? orgMatches(db.industryOpsRecords)
      : [],
    documents: orgMatches(db.documents),
    documentAuditLogs: orgMatches(db.documentAuditLogs),
    roleMatrices: canSeeOrgDirectory
      ? Object.fromEntries(
          Object.entries(db.roleMatrices ?? {}).filter(([key]) =>
            key.startsWith(`${effectiveOrgId.toUpperCase()}::`)
          )
        )
      : {},
    storeTransfers: canView('wm') ? orgMatches(db.storeTransfers) : [],
    pmSchedules: canView('pm') || canView('pp') || canView('dashboard') ? orgMatches(db.pmSchedules) : [],
    calibrationRecords: canView('pm') || canView('qm') || canView('pp') ? orgMatches(db.calibrationRecords) : [],
    marketComplaints: canView('qm') || canView('sd') ? orgMatches(db.marketComplaints) : [],
    obycAccountRules: canView('mm') || canView('fi') || canView('wm') || canView('admin')
      ? orgMatches(db.obycAccountRules)
      : [],
    materialDocuments: canView('mm') || canView('wm') || canView('qm') || canView('fi')
      ? orgMatches(db.materialDocuments)
      : [],
    poHistory: canView('mm') || canView('wm') || canView('fi')
      ? orgMatches(db.poHistory)
      : [],
    vendorPayments: canView('mm') || canView('fi')
      ? orgMatches(db.vendorPayments)
      : [],
    p2pDocumentLinks: canView('mm') || canView('wm') || canView('qm') || canView('fi') || canView('gate')
      ? orgMatches(db.p2pDocumentLinks)
      : [],
    wmStorageTypes: canView('wm') || canView('qm') || canView('pp') || canView('admin')
      ? orgMatches(db.wmStorageTypes)
      : [],
    wmBins: canView('wm') || canView('qm') || canView('pp') || canView('sd') || canView('admin')
      ? orgMatches(db.wmBins)
      : [],
    storageUnits: canView('wm') || canView('qm') || canView('pp') || canView('sd')
      ? orgMatches(db.storageUnits)
      : [],
    warehouseTasks: canView('wm') || canView('qm') || canView('pp') || canView('sd')
      ? orgMatches(db.warehouseTasks)
      : [],
    dispensingBooths: canView('wm') || canView('pp') || canView('qm') || canView('pm')
      ? orgMatches(db.dispensingBooths)
      : [],
    boothLineClearances: canView('wm') || canView('pp') || canView('qm')
      ? orgMatches(db.boothLineClearances)
      : [],
    partialDrumRecords: canView('wm') || canView('pp') || canView('qm')
      ? orgMatches(db.partialDrumRecords)
      : [],
    tempRhLogs: canView('wm') || canView('qm') || canView('pm') || canView('admin')
      ? orgMatches(db.tempRhLogs)
      : [],
    batchRecalls: canView('wm') || canView('qm') || canView('sd') || canView('admin')
      ? orgMatches(db.batchRecalls)
      : [],
    electronicSignatures: canView('wm') || canView('qm') || canView('pp') || canView('admin')
      ? orgMatches(db.electronicSignatures)
      : [],
    wmExceptions: canView('wm') || canView('qm') || canView('pp') || canView('admin')
      ? orgMatches(db.wmExceptions)
      : [],
    ppWorkCenters: canView('pp') || canView('pm') || canView('qm') || canView('co') || canView('admin')
      ? orgMatches(db.ppWorkCenters)
      : [],
    ppMasterRecipes: canView('pp') || canView('qm') || canView('plm') || canView('admin')
      ? orgMatches(db.ppMasterRecipes)
      : [],
    ppProductionVersions: canView('pp') || canView('qm') || canView('mm') || canView('admin')
      ? orgMatches(db.ppProductionVersions)
      : [],
    ppPlannedOrders: canView('pp') || canView('mm') || canView('sd') || canView('admin')
      ? orgMatches(db.ppPlannedOrders)
      : [],
    ppMrns: canView('pp') || canView('wm') || canView('qm') || canView('mm') || canView('admin')
      ? orgMatches(db.ppMrns)
      : [],
    ppPhaseConfirmations: canView('pp') || canView('qm') || canView('co') || canView('admin')
      ? orgMatches(db.ppPhaseConfirmations)
      : [],
    ppIpqcChecks: canView('pp') || canView('qm') || canView('admin')
      ? orgMatches(db.ppIpqcChecks)
      : [],
    ppFgHandovers: canView('pp') || canView('wm') || canView('qm') || canView('sd') || canView('admin')
      ? orgMatches(db.ppFgHandovers)
      : [],
    ppOrderCostings: canView('pp') || canView('co') || canView('fi') || canView('admin')
      ? orgMatches(db.ppOrderCostings)
      : [],
    ppDeviations: canView('pp') || canView('qm') || canView('admin')
      ? orgMatches(db.ppDeviations)
      : [],
    sdEnterpriseAreas: canView('sd') || canView('fi') || canView('wm') || canView('admin')
      ? orgMatches(db.sdEnterpriseAreas)
      : [],
    sdPricingConditions: canView('sd') || canView('fi') || canView('admin')
      ? orgMatches(db.sdPricingConditions)
      : [],
    sdInquiries: canView('sd') || canView('admin')
      ? orgMatches(db.sdInquiries)
      : [],
    sdContracts: canView('sd') || canView('fi') || canView('admin')
      ? orgMatches(db.sdContracts)
      : [],
    sdDeliveries: canView('sd') || canView('wm') || canView('fi') || canView('gate') || canView('admin')
      ? orgMatches(db.sdDeliveries)
      : [],
    sdCustomerPayments: canView('sd') || canView('fi') || canView('admin')
      ? orgMatches(db.sdCustomerPayments)
      : [],
    sdReturnOrders: canView('sd') || canView('qm') || canView('wm') || canView('fi') || canView('admin')
      ? orgMatches(db.sdReturnOrders)
      : [],
    sdExportDocs: canView('sd') || canView('fi') || canView('gate') || canView('admin')
      ? orgMatches(db.sdExportDocs)
      : [],
    sdGstEinvoiceLogs: canView('sd') || canView('fi') || canView('admin')
      ? orgMatches(db.sdGstEinvoiceLogs)
      : [],
    sdCreditReleases: canView('sd') || canView('fi') || canView('admin')
      ? orgMatches(db.sdCreditReleases)
      : [],
    tenantNumberSequences: canView('admin') ? orgMatches(db.tenantNumberSequences) : [],
    integrationOutbox: canView('admin') ? orgMatches(db.integrationOutbox) : [],
    foundationApprovals: canView('admin') || canView('qm') || canView('fi')
      ? orgMatches(db.foundationApprovals)
      : [],
    foundationConfigs: canView('admin') ? orgMatches(db.foundationConfigs) : [],
    hrLetters: canView('hcm') ? orgMatches(db.hrLetters) : [],
    employeeLedgers: hideSensitiveCompensation ? [] : canView('hcm') || canView('payroll') ? orgMatches(db.employeeLedgers) : [],
    eLogTemplates: canView('elog') ? orgMatches(db.eLogTemplates) : [],
    eLogEntries: canView('elog') ? orgMatches(db.eLogEntries) : [],
    scanAuditLogs:
      canView('admin') || canView('wm') || canView('pp') || canView('pm') || canView('qm') || canView('sd')
        ? orgMatches(db.scanAuditLogs)
        : [],
    weighingBalances:
      canView('admin') || canView('wm') || canView('pp') || canView('pm') || canView('qm')
        ? orgMatches(db.weighingBalances)
        : [],
    dispensingAuditLogs:
      canView('admin') || canView('wm') || canView('pp') || canView('pm') || canView('qm')
        ? orgMatches(db.dispensingAuditLogs)
        : [],
    sopQuestions: (() => {
      if (!canView('training') && !canView('qm') && !canView('admin') && !canView('hcm')) return [];
      const canSeeKeys =
        isSuperSuperAdmin(user) ||
        Boolean(user.isSuperAdmin) ||
        checkUserPrivilege(user, 'qm', 'edit') ||
        checkUserPrivilege(user, 'qm', 'approve') ||
        checkUserPrivilege(user, 'training', 'edit') ||
        checkUserPrivilege(user, 'training', 'approve') ||
        checkUserPrivilege(user, 'hcm', 'edit');
      return orgMatches(db.sopQuestions).map((q) => {
        if (canSeeKeys) return q;
        const { correctOptionIndex: _hidden, ...safe } = q;
        return safe;
      });
    })(),
    trainingAuditLogs:
      canView('training') || canView('qm') || canView('admin') || canView('hcm')
        ? orgMatches(db.trainingAuditLogs)
        : [],
    trainingEscalationAlerts:
      canView('training') || canView('qm') || canView('admin') || canView('hcm')
        ? orgMatches(db.trainingEscalationAlerts)
        : [],
    labelTemplates: orgMatches(db.labelTemplates),
    e2eTraces: canView('e2e') || canView('dashboard') ? orgMatches(db.e2eTraces) : [],
    suiteRecords: orgMatches(db.suiteRecords)
      .filter((r) => (unrestrictedRoot || !r.isDeleted) && canView(r.moduleKey))
      .map((r) => {
        if (r.moduleKey === 'suite_pam360') {
          return {
            ...r,
            data: {
              ...r.data,
              vaultSecretRef: r.data.vaultSecretRef ? '•••••••• (Vault Masked)' : '',
            },
          };
        }
        return r;
      }),
  };
}

export function sanitizePrivilegeMatrixNoDelete(matrix: UserPrivilegeMatrix): UserPrivilegeMatrix {
  const next = {} as UserPrivilegeMatrix;
  for (const mod of ALL_MODULES) {
    const src = matrix[mod.key] ?? { view: false, add: false, edit: false, delete: false, print: false, approve: false };
    const canView = mod.key === 'purge' ? false : Boolean(src.view);
    next[mod.key] = {
      view: canView,
      add: mod.key === 'purge' ? false : Boolean(src.add),
      edit: mod.key === 'purge' ? false : Boolean(src.edit),
      delete: false, // Default lifetime safety
      print: mod.key === 'purge' ? false : typeof src.print === 'boolean' ? src.print : canView,
      approve: mod.key === 'purge' ? false : Boolean(src.approve),
    };
  }
  return next;
}

export function sanitizePrivilegeMatrixForAdmin(matrix: UserPrivilegeMatrix): UserPrivilegeMatrix {
  const next = {} as UserPrivilegeMatrix;
  for (const mod of ALL_MODULES) {
    const src = matrix[mod.key] ?? { view: false, add: false, edit: false, delete: false, print: false, approve: false };
    const canView = mod.key === 'purge' ? false : Boolean(src.view);
    next[mod.key] = {
      view: canView,
      add: mod.key === 'purge' ? false : Boolean(src.add),
      edit: mod.key === 'purge' ? false : Boolean(src.edit),
      delete: mod.key === 'purge' || mod.key === 'admin' ? false : Boolean(src.delete),
      print: mod.key === 'purge' ? false : typeof src.print === 'boolean' ? src.print : canView,
      approve: mod.key === 'purge' ? false : Boolean(src.approve),
    };
  }
  return next;
}

export function computeAuditEntryHash(
  entry: Omit<AuditLogEntry, 'entryHash'>,
  prevHash: string
): string {
  const canonical = JSON.stringify({
    prevHash,
    id: entry.id,
    organisation_id: entry.organisation_id,
    userId: entry.userId,
    timestamp: entry.timestamp,
    module: entry.module,
    action: entry.action,
    recordRef: entry.recordRef,
    oldValue: entry.oldValue,
    newValue: entry.newValue,
    roleLevelId: entry.roleLevelId ?? null,
    makerUserId: entry.makerUserId ?? null,
    checkerUserId: entry.checkerUserId ?? null,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function verifyAuditTrailIntegrity(auditLogs: AuditLogEntry[]): {
  ok: boolean;
  totalEntries: number;
  chainedEntries: number;
  legacyUnchainedEntries: number;
  tamperedIds: string[];
  brokenLinkIds: string[];
} {
  // Audit logs are stored newest-first; walk oldest-to-newest for chain verification
  const chronological = [...auditLogs].reverse();
  let chainedEntries = 0;
  let legacyUnchainedEntries = 0;
  let lastVerifiedHash: string | null = null;
  const tamperedIds: string[] = [];
  const brokenLinkIds: string[] = [];

  for (const entry of chronological) {
    if (!entry.entryHash) {
      legacyUnchainedEntries += 1;
      continue;
    }
    chainedEntries += 1;
    const expectedPrev = entry.prevHash ?? 'GENESIS';
    if (lastVerifiedHash && expectedPrev !== lastVerifiedHash) {
      brokenLinkIds.push(entry.id);
    }
    const recomputed = computeAuditEntryHash(entry, expectedPrev);
    if (recomputed !== entry.entryHash) {
      tamperedIds.push(entry.id);
    }
    lastVerifiedHash = entry.entryHash;
  }

  return {
    ok: tamperedIds.length === 0 && brokenLinkIds.length === 0,
    totalEntries: auditLogs.length,
    chainedEntries,
    legacyUnchainedEntries,
    tamperedIds,
    brokenLinkIds,
  };
}

export function appendServerAudit(
  db: ErpDatabaseState,
  actor: ErpUser,
  orgId: string,
  params: {
    module: string;
    action: AuditLogEntry['action'];
    recordRef: string;
    oldValue: string;
    newValue: string;
    createdByUserId?: string;
    createdByName?: string;
    approvedByUserId?: string;
    approvedByName?: string;
    approvedAt?: string;
    isOverride?: boolean;
    bypassedRule?: string;
    cfrPart11Meaning?: string;
    makerUserId?: string;
    checkerUserId?: string;
    reasonForChange?: string;
    ipOrDeviceInfo?: string;
  }
): AuditLogEntry[] {
  const ts = new Date().toISOString();
  const isOverrideActor = Boolean(params.isOverride && isSuperAdminOrRoot(actor));
  const isRoot = isSuperSuperAdmin(actor);
  const effectiveAction: AuditLogEntry['action'] = isOverrideActor
    ? isRoot
      ? 'SUPER_SUPER_ADMIN_OVERRIDE'
      : 'SUPER_ADMIN_OVERRIDE'
    : params.action;
  const tag = isRoot ? 'SUPER_SUPER_ADMIN_OVERRIDE' : 'SUPER_ADMIN_OVERRIDE';
  const defaultCfrMeaning = isOverrideActor
    ? `Privilege/SoD Override by ${actor.roleTitle}`
    : effectiveAction === 'APPROVE'
      ? 'Approved / Electronic Sign-Off'
      : effectiveAction === 'REJECT'
        ? 'Rejected during Review'
        : undefined;
  const cfrMeta = buildCfrPart11AuditMeta(actor, {
    cfrPart11Meaning: params.cfrPart11Meaning || defaultCfrMeaning,
    makerUserId: params.makerUserId || params.createdByUserId,
    checkerUserId: params.checkerUserId || params.approvedByUserId,
    timestampUtc: ts,
  });
  const prevHash = db.auditLogs[0]?.entryHash || 'GENESIS';
  const baseEntry: Omit<AuditLogEntry, 'entryHash'> = {
    id: makeId('aud'),
    organisation_id: orgId,
    userId: actor.id,
    userName: actor.name,
    userRole: actor.roleTitle,
    timestamp: ts,
    module: params.module,
    action: effectiveAction,
    recordRef: redactSensitiveAuditText(params.recordRef),
    oldValue: redactSensitiveAuditText(params.oldValue),
    newValue: redactSensitiveAuditText(
      isOverrideActor && !params.newValue.includes(tag)
        ? `[${tag}] ${params.newValue}`
        : params.newValue
    ),
    createdByUserId: params.createdByUserId,
    createdByName: params.createdByName,
    approvedByUserId: params.approvedByUserId,
    approvedByName: params.approvedByName,
    approvedAt: params.approvedAt,
    reasonForChange: params.reasonForChange ? redactSensitiveAuditText(params.reasonForChange) : undefined,
    ipOrDeviceInfo: params.ipOrDeviceInfo,
    prevHash,
    ...cfrMeta,
    ...(isOverrideActor
      ? {
          OVERRIDE_ACTION: true,
          User_ID: actor.id,
          Role: actor.roleTemplate,
          Module: params.module,
          Record_ID: params.recordRef,
          Bypassed_Rule: params.bypassedRule || params.action,
          Before_Value: redactSensitiveAuditText(params.oldValue),
          After_Value: redactSensitiveAuditText(params.newValue),
          Server_Timestamp: ts,
        }
      : {}),
  };
  const entry: AuditLogEntry = {
    ...baseEntry,
    entryHash: computeAuditEntryHash(baseEntry, prevHash),
  };
  return [entry, ...db.auditLogs];
}

// ---------------- Sensitive Audit Redaction ----------------
export function redactSensitiveAuditText(input: string): string {
  if (!input) return '';
  return String(input)
    .replace(/\b(postgres(?:ql)?:\/\/[^\s'"]+)/gi, '[REDACTED_DATABASE_URL]')
    .replace(/\b(Bearer\s+[A-Za-z0-9._-]+)/gi, 'Bearer [REDACTED]')
    .replace(
      /(password|passcode|token|secret|api[_-]?key|authorization|session[_-]?secret|activation[_-]?token|smtp[_-]?pass|fast2sms[_-]?api[_-]?key)\s*([:=])\s*([^\s,;'"}\]]+)/gi,
      '$1$2[REDACTED]'
    );
}

// ---------------- Single-Use Hashed Activation Tokens ----------------
export function hashActivationToken(plainToken: string): string {
  return crypto.createHash('sha256').update(String(plainToken).trim()).digest('hex');
}

export function issueActivationToken(
  db: ErpDatabaseState,
  params: {
    userId: string;
    organisationId: string;
    createdByUserId: string;
    purpose?: 'ACCOUNT_ACTIVATION' | 'PASSWORD_SETUP';
    ttlHours?: number;
  }
): { plainToken: string; expiresAt: string; nextTokens: ActivationTokenRecord[] } {
  const configuredTtl = Number(process.env.ACTIVATION_TOKEN_TTL_HOURS);
  const ttlHours = Number.isFinite(params.ttlHours)
    ? Math.max(1, Math.min(168, params.ttlHours!))
    : Number.isFinite(configuredTtl) && configuredTtl >= 1
      ? Math.min(168, configuredTtl)
      : 24;

  const plainToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashActivationToken(plainToken);
  const nowMs = Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + ttlHours * 60 * 60 * 1000).toISOString();

  // Invalidate any prior unused tokens for the same user so only the latest link works
  const existing = (db.activationTokens ?? []).map((t) =>
    t.userId === params.userId && !t.usedAt ? { ...t, usedAt: createdAt } : t
  );

  const record: ActivationTokenRecord = {
    id: makeId('act'),
    userId: params.userId,
    organisation_id: params.organisationId,
    tokenHash,
    expiresAt,
    usedAt: null,
    createdAt,
    createdByUserId: params.createdByUserId,
    purpose: params.purpose ?? 'ACCOUNT_ACTIVATION',
  };

  return {
    plainToken,
    expiresAt,
    nextTokens: [record, ...existing].slice(0, 2000),
  };
}

export function verifyActivationToken(
  db: ErpDatabaseState,
  plainToken: string
): { valid: true; record: ActivationTokenRecord } | { valid: false; reason: 'INVALID' | 'USED' | 'EXPIRED' } {
  const trimmed = String(plainToken || '').trim();
  if (!trimmed || trimmed.length < 20) return { valid: false, reason: 'INVALID' };
  const targetHash = hashActivationToken(trimmed);
  const targetBuf = Buffer.from(targetHash, 'hex');

  const record = (db.activationTokens ?? []).find((t) => {
    try {
      const recBuf = Buffer.from(t.tokenHash, 'hex');
      if (recBuf.length !== targetBuf.length) return false;
      return crypto.timingSafeEqual(recBuf, targetBuf);
    } catch {
      return false;
    }
  });

  if (!record) return { valid: false, reason: 'INVALID' };
  if (record.usedAt) return { valid: false, reason: 'USED' };
  const expMs = Date.parse(record.expiresAt);
  if (!Number.isFinite(expMs) || Date.now() >= expMs) return { valid: false, reason: 'EXPIRED' };
  return { valid: true, record };
}

