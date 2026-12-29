import type {
  ActionPrivilege,
  ErpDatabaseState,
  ErpUser,
  ModuleKey,
} from '../src/types/erp.ts';
import { appendServerAudit, checkUserPrivilege, isSuperAdminOrRoot, isSuperSuperAdmin } from './erpStore.ts';
import {
  assertMakerCheckerSeparation,
  buildCfrPart11AuditMeta,
  checkApprovalCapUSD,
  getRoleDefinition,
  USD_PER_INR_APPROX,
} from '../src/config/rbac.config.ts';
import { executeWmEwmMutation } from './wmMutations.ts';
import { executePpPiMutation } from './ppMutations.ts';
import { executeSdO2cMutation } from './sdMutations.ts';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  type DomainMutationContext,
  type DomainMutationOutcome,
  type ErpDomainKey,
} from './domains/shared.ts';
import { executeMmDomainMutation, MM_DOMAIN_ACTIONS } from './domains/mm/index.ts';
import { executeFicoDomainMutation, FICO_DOMAIN_ACTIONS } from './domains/fico/index.ts';
import { executeQmDomainMutation, QM_DOMAIN_ACTIONS } from './domains/qm/index.ts';
import { executeHcmDomainMutation, HCM_DOMAIN_ACTIONS } from './domains/hcm/index.ts';
import { executeGovernanceDomainMutation, GOVERNANCE_DOMAIN_ACTIONS } from './domains/governance/index.ts';

export { BadRequestError, ConflictError, ForbiddenError };

export function resolveMutationDomain(actionName: string): ErpDomainKey | 'extended' | null {
  if (MM_DOMAIN_ACTIONS.has(actionName)) return 'mm';
  if (FICO_DOMAIN_ACTIONS.has(actionName)) return 'fico';
  if (QM_DOMAIN_ACTIONS.has(actionName)) return 'qm';
  if (HCM_DOMAIN_ACTIONS.has(actionName)) return 'hcm';
  if (GOVERNANCE_DOMAIN_ACTIONS.has(actionName)) return 'governance';
  return null;
}

const DOMAIN_EXECUTORS = [
  executeMmDomainMutation,
  executeFicoDomainMutation,
  executeQmDomainMutation,
  executeHcmDomainMutation,
  executeGovernanceDomainMutation,
];

let _activeOverrideReasons: string[] | null = null;

function recordOverrideBypass(reason: string) {
  if (_activeOverrideReasons) {
    _activeOverrideReasons.push(reason);
  }
}

function requirePriv(user: ErpUser, module: ModuleKey, action: ActionPrivilege) {
  if (isSuperAdminOrRoot(user)) {
    if (isSuperSuperAdmin(user)) {
      if (action === 'delete' || !user.privileges[module]?.[action]) {
        recordOverrideBypass(`privilege:${module}:${action}`);
      }
      return;
    }
    if (module === 'purge') {
      throw new ForbiddenError('Tenant purge is strictly restricted to the Root Developer.');
    }
    if (action === 'delete' || !user.privileges[module]?.[action]) {
      recordOverrideBypass(`privilege:${module}:${action}`);
    }
    return;
  }
  if (action === 'delete') {
    throw new ForbiddenError(
      'Lifetime Data Retention active: standard DELETE operations are permanently blocked.'
    );
  }
  if (!checkUserPrivilege(user, module, action)) {
    throw new ForbiddenError(
      `Access denied: "${action.toUpperCase()}" privilege on ${module.toUpperCase()} is required.`
    );
  }
}

function assertMakerChecker(
  user: ErpUser,
  record: { createdByUserId?: string; lastModifiedByUserId?: string },
  docLabel: string,
) {
  const { conflict, isOverrideEligible } = assertMakerCheckerSeparation(user, [
    record.createdByUserId,
    record.lastModifiedByUserId,
  ]);
  if (conflict) {
    if (isOverrideEligible) {
      const roleDef = getRoleDefinition(user);
      recordOverrideBypass(`maker_checker:${docLabel}:${roleDef.id}`);
      return;
    }
    throw new ForbiddenError(
      `Maker-Checker lock: You cannot verify or approve ${docLabel} because you created or last modified it. A different authorised reviewer must complete this sign-off.`
    );
  }
}

function assertFinancialApprovalCap(user: ErpUser, amountInr: number, docLabel: string) {
  if (!Number.isFinite(amountInr) || amountInr <= 0) return;
  const amountUsd = amountInr * USD_PER_INR_APPROX;
  const check = checkApprovalCapUSD(user, amountUsd);
  if (!check.allowed) {
    if (isSuperAdminOrRoot(user)) {
      recordOverrideBypass(`approval_cap:${docLabel}:${check.roleLevelId}`);
      return;
    }
    const approxCapInr = Math.round((check.capUSD ?? 0) / USD_PER_INR_APPROX);
    throw new ForbiddenError(
      `Approval cap exceeded for ${docLabel}: your role tier (${check.roleTitle}, ${check.roleLevelId}) is limited to $${(check.capUSD ?? 0).toLocaleString('en-US')} (~₹${approxCapInr.toLocaleString('en-IN')}). Escalate to a higher approval tier.`
    );
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function executeServerErpMutation(params: {
  db: ErpDatabaseState;
  user: ErpUser;
  orgId: string;
  actionName: string;
  payload: any;
}): DomainMutationOutcome {
  const { db, user, orgId, actionName, payload } = params;
  const overrides: string[] = [];
  _activeOverrideReasons = overrides;
  let outcome: DomainMutationOutcome;
  try {
    const ctx: DomainMutationContext = {
      db,
      user,
      orgId,
      actionName,
      payload,
      helpers: {
        recordOverrideBypass,
        requirePriv,
        assertMakerChecker,
        assertFinancialApprovalCap,
      },
    };
    let resolved: DomainMutationOutcome | null = null;
    for (const executor of DOMAIN_EXECUTORS) {
      resolved = executor(ctx);
      if (resolved) break;
    }
    if (!resolved) {
      resolved =
        executeWmEwmMutation({ db, user, orgId, actionName, payload, BadRequestError, ForbiddenError }) ??
        executePpPiMutation({ db, user, orgId, actionName, payload, BadRequestError, ForbiddenError }) ??
        executeSdO2cMutation({ db, user, orgId, actionName, payload, BadRequestError, ForbiddenError });
    }
    if (!resolved) {
      throw new BadRequestError(`Unknown ERP mutation action: ${actionName}`);
    }
    outcome = resolved;
  } finally {
    _activeOverrideReasons = null;
  }

  if (isSuperAdminOrRoot(user) && overrides.length > 0) {
    const tagSummary = Array.from(new Set(overrides)).join(', ');
    const isRoot = isSuperSuperAdmin(user);
    const overrideAction = isRoot ? 'SUPER_SUPER_ADMIN_OVERRIDE' : 'SUPER_ADMIN_OVERRIDE';
    const ts = new Date().toISOString();
    const recordRef = String(payload?.recordId || payload?.id || payload?.batchId || payload?.trainingId || payload?.logId || payload?.empId || actionName);
    if (outcome.db.auditLogs.length > db.auditLogs.length && outcome.db.auditLogs[0]) {
      const [latest, ...rest] = outcome.db.auditLogs;
      const nextNewValue = latest.newValue.includes(overrideAction)
        ? latest.newValue
        : `[${overrideAction}: ${tagSummary}] ${latest.newValue}`;
      outcome = {
        ...outcome,
        db: {
          ...outcome.db,
          auditLogs: [
            {
              ...latest,
              ...buildCfrPart11AuditMeta(user, {
                cfrPart11Meaning: `RBAC/SoD Override (${tagSummary})`,
                makerUserId: latest.createdByUserId,
                checkerUserId: user.id,
                timestampUtc: latest.timestamp || ts,
              }),
              action: overrideAction,
              newValue: nextNewValue,
              OVERRIDE_ACTION: true,
              User_ID: user.id,
              Role: user.roleTemplate,
              Module: latest.module || actionName,
              Record_ID: latest.recordRef || recordRef,
              Bypassed_Rule: tagSummary,
              Before_Value: latest.oldValue,
              After_Value: nextNewValue,
              Server_Timestamp: latest.timestamp || ts,
            },
            ...rest,
          ],
        },
      };
    } else {
      outcome = {
        ...outcome,
        db: {
          ...outcome.db,
          auditLogs: appendServerAudit(outcome.db, user, orgId, {
            module: actionName,
            action: overrideAction,
            recordRef,
            oldValue: 'Restricted workflow/privilege guard',
            newValue: `Override executed (${tagSummary}) · ${outcome.message}`,
            isOverride: true,
            bypassedRule: tagSummary,
          }),
        },
      };
    }
  }
  return outcome;
}
