import type { ErpDatabaseState, ErpUser } from '../src/types/erp.ts';
import { loadAndValidateEnv } from './envConfig.ts';
import {
  appendServerAudit,
  buildGuestSandboxUser,
  getErpStoreSync,
  isSuperSuperAdmin,
  refreshStoreFromPostgresIfStale,
  saveErpStore,
  type SessionClaims,
} from './erpStore.ts';
import { loadUserFromRegistryPostgres } from './pgAdapter.ts';

export type AccountScope = 'GLOBAL_SUPER_SUPER_ADMIN' | 'TENANT_SUPER_ADMIN' | 'TENANT_STAFF' | 'GUEST_SANDBOX';

export interface ResolvedAccountContext {
  user: ErpUser;
  scope: AccountScope;
  isGlobalSuperSuperAdmin: boolean;
  isTenantSuperAdmin: boolean;
  authorizedOrgId: string;
  resolvedFrom: 'GUEST' | 'MEMORY_CACHE' | 'PG_REFRESH' | 'PG_REGISTRY';
}

export type AccountResolutionResult =
  | { ok: true; context: ResolvedAccountContext }
  | {
      ok: false;
      code: 'ACCOUNT_NOT_FOUND' | 'ACCOUNT_INACTIVE' | 'DATABASE_UNAVAILABLE';
      httpStatus: 401 | 403 | 503;
      reason: string;
      error: string;
    };

function classifyAccount(user: ErpUser, claims: SessionClaims): ResolvedAccountContext['scope'] {
  if (claims.isGuest || user.isGuest) return 'GUEST_SANDBOX';
  if (isSuperSuperAdmin(user)) return 'GLOBAL_SUPER_SUPER_ADMIN';
  if (user.status === 'ACTIVE' && (user.isSuperAdmin || user.roleTemplate === 'SUPER_ADMIN')) {
    return 'TENANT_SUPER_ADMIN';
  }
  return 'TENANT_STAFF';
}

function recordResolutionFailureAudit(
  db: ErpDatabaseState,
  claims: SessionClaims,
  reason: string,
  meta?: { path?: string; ip?: string }
): void {
  try {
    const fallbackOrg = claims.orgId || db.organisations[0]?.organisation_id || 'SYSTEM';
    const systemActor: ErpUser = {
      id: 'system-account-resolver',
      organisation_id: fallbackOrg,
      name: 'Account Resolver',
      department: 'Security',
      roleTitle: 'System',
      roleTemplate: 'GUEST_VIEWER',
      status: 'ACTIVE',
      privileges: {} as ErpUser['privileges'],
      createdAt: new Date().toISOString(),
    };
    const nextDb: ErpDatabaseState = {
      ...db,
      auditLogs: appendServerAudit(db, systemActor, fallbackOrg, {
        module: 'Auth Security',
        action: 'ACCESS_DENIED',
        recordRef: claims.uid || 'UNKNOWN_UID',
        oldValue: meta?.path || 'Protected API',
        newValue: `Account resolution denied: ${reason}`,
        ipOrDeviceInfo: meta?.ip,
      }),
    };
    saveErpStore(nextDb);
  } catch {
    // Audit recording must never mask the primary auth response
  }
}

/**
 * Central server-side account resolution service.
 * NEVER trusts browser-supplied account IDs and NEVER auto-creates replacement accounts.
 * Resolves strictly from verified session claims across cache -> authoritative PostgreSQL refresh -> user registry.
 */
export async function resolveAuthenticatedAccount(
  claims: SessionClaims,
  meta?: { path?: string; ip?: string; requireActive?: boolean }
): Promise<AccountResolutionResult> {
  if (claims.isGuest) {
    const guestUser = buildGuestSandboxUser(claims.guestRole ?? 'OFFICER', claims.orgId || 'ORG-DEMO');
    return {
      ok: true,
      context: {
        user: guestUser,
        scope: 'GUEST_SANDBOX',
        isGlobalSuperSuperAdmin: false,
        isTenantSuperAdmin: false,
        authorizedOrgId: guestUser.organisation_id,
        resolvedFrom: 'GUEST',
      },
    };
  }

  const uid = String(claims.uid || '').trim();
  if (!uid) {
    return {
      ok: false,
      code: 'ACCOUNT_NOT_FOUND',
      httpStatus: 401,
      reason: 'MISSING_CLAIM_UID',
      error: 'Account no longer exists.',
    };
  }

  let db = getErpStoreSync();
  let user = db.users.find((u) => u.id === uid);
  let resolvedFrom: ResolvedAccountContext['resolvedFrom'] = 'MEMORY_CACHE';

  // On cache miss, force-refresh authoritative PostgreSQL state (fixes stale Vercel lambda caches)
  const cfg = loadAndValidateEnv();
  if (!user && cfg.databaseUrl) {
    await refreshStoreFromPostgresIfStale(0, true);
    db = getErpStoreSync();
    user = db.users.find((u) => u.id === uid);
    if (user) {
      resolvedFrom = 'PG_REFRESH';
    }
  }

  // Secondary authoritative lookup in public.erp_users_registry (never creates fake accounts)
  if (!user && cfg.databaseUrl) {
    const regRes = await loadUserFromRegistryPostgres<ErpUser>(uid);
    if (regRes.status === 'OK' && regRes.found && regRes.user?.id === uid) {
      user = regRes.user;
      resolvedFrom = 'PG_REGISTRY';
      // Hydrate memory cache with the authoritative record so downstream RBAC checks see it
      if (!db.users.some((u) => u.id === user!.id)) {
        db = { ...db, users: [...db.users, user] };
        saveErpStore(db);
      }
    } else if (regRes.status === 'ERROR') {
      recordResolutionFailureAudit(db, claims, `DATABASE_UNAVAILABLE (${regRes.error})`, meta);
      return {
        ok: false,
        code: 'DATABASE_UNAVAILABLE',
        httpStatus: 503,
        reason: 'PG_REGISTRY_UNAVAILABLE',
        error: 'Unable to verify account against PostgreSQL right now. Please retry shortly.',
      };
    }
  }

  if (!user) {
    recordResolutionFailureAudit(db, claims, 'ACCOUNT_NOT_FOUND', meta);
    return {
      ok: false,
      code: 'ACCOUNT_NOT_FOUND',
      httpStatus: 401,
      reason: 'USER_NOT_FOUND',
      error: 'Account no longer exists.',
    };
  }

  if (meta?.requireActive && user.status !== 'ACTIVE') {
    recordResolutionFailureAudit(db, claims, `ACCOUNT_STATUS_${user.status}`, meta);
    return {
      ok: false,
      code: 'ACCOUNT_INACTIVE',
      httpStatus: 403,
      reason: `ACCOUNT_STATUS_${user.status}`,
      error: `Account status is ${user.status}. Active account required.`,
    };
  }

  const scope = classifyAccount(user, claims);
  return {
    ok: true,
    context: {
      user,
      scope,
      isGlobalSuperSuperAdmin: scope === 'GLOBAL_SUPER_SUPER_ADMIN',
      isTenantSuperAdmin: scope === 'TENANT_SUPER_ADMIN',
      authorizedOrgId: user.organisation_id,
      resolvedFrom,
    },
  };
}
