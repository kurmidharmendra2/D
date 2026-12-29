import type {
  ActionPrivilege,
  ErpDatabaseState,
  ErpUser,
  ModuleKey,
} from '../../src/types/erp.ts';

export type ErpDomainKey = 'mm' | 'qm' | 'fico' | 'hcm' | 'governance';

export interface DomainMutationOutcome {
  db: ErpDatabaseState;
  message: string;
  result?: unknown;
}

export interface DomainMutationHelpers {
  recordOverrideBypass: (reason: string) => void;
  requirePriv: (user: ErpUser, module: ModuleKey, action: ActionPrivilege) => void;
  assertMakerChecker: (
    user: ErpUser,
    record: { createdByUserId?: string; lastModifiedByUserId?: string },
    docLabel: string
  ) => void;
  assertFinancialApprovalCap: (user: ErpUser, amountInr: number, docLabel: string) => void;
}

export interface DomainMutationContext {
  db: ErpDatabaseState;
  user: ErpUser;
  orgId: string;
  actionName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any;
  helpers: DomainMutationHelpers;
}

export type DomainMutationExecutor = (ctx: DomainMutationContext) => DomainMutationOutcome | null;

export class ForbiddenError extends Error {
  statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export class BadRequestError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'BadRequestError';
  }
}

export class ConflictError extends Error {
  statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}
