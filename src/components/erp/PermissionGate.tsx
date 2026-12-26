import React from 'react';
import { useErp } from '../../context/ErpContext';
import type { GranularAction } from '../../config/granularRbac.config';
import type { ModuleKey } from '../../types/erp';

export interface PermissionGateProps {
  module: ModuleKey;
  stage?: string;
  transaction?: string;
  option?: string;
  action: GranularAction | Capitalize<GranularAction>;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Reusable 4-level RBAC gate enforcing Module -> Stage -> Transaction -> Option
 * across View, Add, Edit, Delete, Print, and Approve flags.
 */
export const PermissionGate: React.FC<PermissionGateProps> = ({
  module,
  stage,
  transaction,
  option,
  action,
  fallback = null,
  children,
}) => {
  const { canGranular } = useErp();
  const normalizedAction = action.toLowerCase() as GranularAction;
  const allowed = canGranular({ module, stage, transaction, option }, normalizedAction);
  if (!allowed) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
};
