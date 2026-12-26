import type {
  AllowedUserDoc,
  HeaderColumnConfig,
  HeaderConfigDoc,
  RolePermissions,
  StaffRole,
  WorkerPoolDoc,
} from '../types/inventory';

export const ALL_OPERATIONAL_AREAS = [
  'Daily Operations',
  'MFR & BOM',
  'RM Inventory',
  'Forecast & Alerts',
  'Warehouses & POs',
  'Reports & Exports',
  'Shopify & QuickBooks',
  'Audit Trail',
  'Admin Approvals',
  'Worker Pools',
  'Access Control',
  'Mobile Floor',
] as const;

export const ALL_MATERIAL_GROUPS = [
  'API',
  'Compensating Diluent',
  'Excipient',
  'Coating',
  'Solvent',
  'Colour',
] as const;

export const ROLE_LABELS: Record<StaffRole, string> = {
  Admin: 'Admin (Full Control)',
  Manager: 'Manager (Plant Operations)',
  QA_Supervisor: 'QA Supervisor (Quality & Release)',
  Operator: 'Operator (Store Floor & Scan)',
  Viewer: 'Viewer (Read-Only Auditor)',
};

export const ROLE_RIGHTS_SUMMARY: Record<
  StaffRole,
  {
    summary: string;
    canRectifyDefault: boolean;
    canModifyHeadersDefault: boolean;
    canApproveQc: boolean;
    canReceiveStock: boolean;
    canDeleteLot: boolean;
    canEditMfr: boolean;
    canCreatePo: boolean;
    canManageUsers: boolean;
    canSyncIntegrations: boolean;
  }
> = {
  Admin: {
    summary:
      'Unrestricted governance: manage authorized users by ID/area/location, modify headers, rectify any data with audit trail, delete lots, and sync integrations.',
    canRectifyDefault: true,
    canModifyHeadersDefault: true,
    canApproveQc: true,
    canReceiveStock: true,
    canDeleteLot: true,
    canEditMfr: true,
    canCreatePo: true,
    canManageUsers: true,
    canSyncIntegrations: true,
  },
  Manager: {
    summary:
      'Operational lead: rectify RM lots & MFR/BOM within assigned areas/locations, modify allowed headers with audit trail, generate POs, and review audit logs.',
    canRectifyDefault: true,
    canModifyHeadersDefault: true,
    canApproveQc: true,
    canReceiveStock: true,
    canDeleteLot: false,
    canEditMfr: true,
    canCreatePo: true,
    canManageUsers: false,
    canSyncIntegrations: true,
  },
  QA_Supervisor: {
    summary:
      'Quality compliance: inspect Quarantine/Undertest lots, approve/hold stock, and rectify retest/expiry/QC quantities with mandatory audit reason.',
    canRectifyDefault: true,
    canModifyHeadersDefault: false,
    canApproveQc: true,
    canReceiveStock: false,
    canDeleteLot: false,
    canEditMfr: false,
    canCreatePo: false,
    canManageUsers: false,
    canSyncIntegrations: false,
  },
  Operator: {
    summary:
      'Floor execution: barcode scanning, picking/cycle counts, and challan quarantine receipts strictly within assigned locations and material groups.',
    canRectifyDefault: false,
    canModifyHeadersDefault: false,
    canApproveQc: false,
    canReceiveStock: true,
    canDeleteLot: false,
    canEditMfr: false,
    canCreatePo: false,
    canManageUsers: false,
    canSyncIntegrations: false,
  },
  Viewer: {
    summary:
      'Read-only inspection: view inventory, MFRs, forecasts, and audit trail in assigned locations/areas and export CSV/PDF reports.',
    canRectifyDefault: false,
    canModifyHeadersDefault: false,
    canApproveQc: false,
    canReceiveStock: false,
    canDeleteLot: false,
    canEditMfr: false,
    canCreatePo: false,
    canManageUsers: false,
    canSyncIntegrations: false,
  },
};

export const INVENTORY_COLUMN_DEFAULTS: HeaderColumnConfig[] = [
  { key: 'entityCode', label: 'Entity', defaultLabel: 'Entity', visible: true },
  { key: 'divisionCode', label: 'Div', defaultLabel: 'Div', visible: true },
  { key: 'storeCode', label: 'Store', defaultLabel: 'Store', visible: true },
  { key: 'materialType', label: 'Type', defaultLabel: 'Type', visible: true },
  { key: 'controlNo', label: 'Control No', defaultLabel: 'Control No', visible: true },
  { key: 'retestDate', label: 'Retest Date', defaultLabel: 'Retest Date', visible: true },
  { key: 'expiryDate', label: 'Expiry Date', defaultLabel: 'Expiry Date', visible: true },
  { key: 'batchDate', label: 'Batch Date', defaultLabel: 'Batch Date', visible: true },
  { key: 'materialSource', label: 'Src', defaultLabel: 'Src', visible: true },
  { key: 'docCode', label: 'Doc Code', defaultLabel: 'Doc Code', visible: true },
  { key: 'docDate', label: 'Doc Date', defaultLabel: 'Doc Date', visible: true },
  { key: 'itemCode', label: 'Material Code', defaultLabel: 'Material Code', visible: true },
  { key: 'name', label: 'Material Name', defaultLabel: 'Material Name', visible: true },
  { key: 'uom', label: 'UOM', defaultLabel: 'UOM', visible: true },
  { key: 'groupCode', label: 'Grp', defaultLabel: 'Grp', visible: true },
  { key: 'vendorName', label: 'Vendor', defaultLabel: 'Vendor', visible: true },
  { key: 'challanNo', label: 'Challan No', defaultLabel: 'Challan No', visible: true },
  { key: 'challanDate', label: 'Challan Date', defaultLabel: 'Challan Date', visible: true },
  { key: 'retestPeriodDays', label: 'Retest Period', defaultLabel: 'Retest Period', visible: true },
  { key: 'poRate', label: 'PO Rate', defaultLabel: 'PO Rate', visible: true },
  { key: 'materialValue', label: 'Material Value', defaultLabel: 'Material Value', visible: true },
  { key: 'quarantineQty', label: 'Quarantine', defaultLabel: 'Quarantine', visible: true },
  { key: 'undertestQty', label: 'Undertest', defaultLabel: 'Undertest', visible: true },
  { key: 'approvedQty', label: 'Approved', defaultLabel: 'Approved', visible: true },
  { key: 'rejectedOwnQty', label: 'Rej Own', defaultLabel: 'Rej Own', visible: true },
  { key: 'rejectedPartyQty', label: 'Rej Party', defaultLabel: 'Rej Party', visible: true },
  { key: 'holdQty', label: 'Hold', defaultLabel: 'Hold', visible: true },
  { key: 'rejectedIssuedQty', label: 'Rej Issued', defaultLabel: 'Rej Issued', visible: true },
];

export const MFR_COLUMN_DEFAULTS: HeaderColumnConfig[] = [
  { key: 'srNo', label: 'Sr.', defaultLabel: 'Sr.', visible: true },
  { key: 'rmCode', label: 'RM Code', defaultLabel: 'RM Code', visible: true },
  { key: 'description', label: 'Material Description', defaultLabel: 'Material Description', visible: true },
  { key: 'functionalCategory', label: 'Category', defaultLabel: 'Category', visible: true },
  { key: 'qtyPerStandardBatch', label: 'Qty / 10 Lac', defaultLabel: 'Qty / 10 Lac', visible: true },
  { key: 'qtyPerTabMg', label: 'Qty / Tab (mg/µL)', defaultLabel: 'Qty / Tab (mg/µL)', visible: true },
  { key: 'qtyPer1000TabsG', label: 'Qty / 1K Tabs (g/mL)', defaultLabel: 'Qty / 1K Tabs (g/mL)', visible: true },
  { key: 'actualBatchQty', label: 'Actual Batch', defaultLabel: 'Actual Batch', visible: true },
  { key: 'uom', label: 'UOM', defaultLabel: 'UOM', visible: true },
  { key: 'grossOrderQty', label: 'Gross Order', defaultLabel: 'Gross Order', visible: true },
  { key: 'releasedStockInHand', label: 'Released Stock', defaultLabel: 'Released Stock', visible: true },
  { key: 'quarantineOnOrderStock', label: 'Quarantine / UT', defaultLabel: 'Quarantine / UT', visible: true },
  { key: 'shortOrExcess', label: 'Short / (Excess)', defaultLabel: 'Short / (Excess)', visible: true },
  { key: 'netPurchaseOrderQty', label: 'Net PO Qty', defaultLabel: 'Net PO Qty', visible: true },
];

export function buildDefaultHeaderConfig(uid: string, wsId: string): Omit<HeaderConfigDoc, 'id'> {
  return {
    ownerId: uid,
    workspaceId: wsId,
    appTitle: 'Dharmendra',
    workspaceSubtitle: 'Dewas Plant — Entity 183 / Division F',
    entityHeaderLabel: 'Entity 183',
    divisionHeaderLabel: 'Div F',
    storeHeaderLabel: 'Store 1',
    reportFooterNote: 'Controlled GMP Inventory, MFR/BOM & Audit Ledger',
    organizationNature: 'Pharma',
    organizationId: 'ORG-PH-183',
    inventoryColumns: INVENTORY_COLUMN_DEFAULTS,
    mfrColumns: MFR_COLUMN_DEFAULTS,
    updatedByEmployeeId: 'EMP-001',
    lastReason: 'Initial default plant & spreadsheet headers',
  };
}

export function buildDefaultAllowedUsers(
  uid: string,
  wsId: string,
  adminEmail: string,
  adminName: string
): Array<Omit<AllowedUserDoc, 'id'>> {
  const cleanEmail = adminEmail || 'admin@enterprise-erp.local';
  return [
    {
      ownerId: uid,
      workspaceId: wsId,
      employeeId: 'EMP-001',
      displayName: adminName || 'Dharmendra (Admin)',
      email: cleanEmail,
      role: 'Admin',
      organizationId: 'ALL',
      allowedOrganizations: ['ALL'],
      allowedAreas: ['ALL'],
      allowedLocations: ['ALL'],
      allowedGroups: ['ALL'],
      canModifyHeaders: true,
      canRectifyData: true,
      status: 'Active',
    },
    {
      ownerId: uid,
      workspaceId: wsId,
      employeeId: 'MGR-102',
      displayName: 'Plant Operations Manager',
      email: 'manager@dharmendra-ops.example',
      role: 'Manager',
      organizationId: 'ORG-PH-183',
      allowedOrganizations: ['ORG-PH-183'],
      allowedAreas: [
        'Daily Operations',
        'MFR & BOM',
        'RM Inventory',
        'Forecast & Alerts',
        'Warehouses & POs',
        'Reports & Exports',
        'Audit Trail',
      ],
      allowedLocations: ['WH01', 'WH02'],
      allowedGroups: ['ALL'],
      canModifyHeaders: true,
      canRectifyData: true,
      status: 'Active',
    },
    {
      ownerId: uid,
      workspaceId: wsId,
      employeeId: 'QA-204',
      displayName: 'QA Inspection Lead',
      email: 'qa.lead@dharmendra-ops.example',
      role: 'QA_Supervisor',
      organizationId: 'ORG-PH-183',
      allowedOrganizations: ['ORG-PH-183'],
      allowedAreas: ['Daily Operations', 'RM Inventory', 'Forecast & Alerts', 'Reports & Exports', 'Audit Trail'],
      allowedLocations: ['WH01', 'WH02'],
      allowedGroups: ['API', 'Excipient', 'Coating', 'Solvent', 'Colour'],
      canModifyHeaders: false,
      canRectifyData: true,
      status: 'Active',
    },
    {
      ownerId: uid,
      workspaceId: wsId,
      employeeId: 'OPR-308',
      displayName: 'Store 1 Floor Operator',
      email: 'operator.wh01@dharmendra-ops.example',
      role: 'Operator',
      organizationId: 'ORG-PH-183',
      allowedOrganizations: ['ORG-PH-183'],
      allowedAreas: ['Daily Operations', 'RM Inventory', 'Reports & Exports', 'Mobile Floor'],
      allowedLocations: ['WH01'],
      allowedGroups: ['Excipient', 'Coating', 'Solvent'],
      canModifyHeaders: false,
      canRectifyData: false,
      status: 'Active',
    },
    {
      ownerId: uid,
      workspaceId: wsId,
      employeeId: 'VWR-410',
      displayName: 'Compliance Auditor',
      email: 'auditor@dharmendra-ops.example',
      role: 'Viewer',
      organizationId: 'ORG-PH-183',
      allowedOrganizations: ['ORG-PH-183'],
      allowedAreas: ['Daily Operations', 'RM Inventory', 'MFR & BOM', 'Reports & Exports', 'Audit Trail'],
      allowedLocations: ['ALL'],
      allowedGroups: ['ALL'],
      canModifyHeaders: false,
      canRectifyData: false,
      status: 'Active',
    },
  ];
}

export function buildDefaultWorkerPools(
  uid: string,
  wsId: string,
  organizationId = 'ORG-PH-183'
): Array<Omit<WorkerPoolDoc, 'id'>> {
  return [
    {
      ownerId: uid,
      workspaceId: wsId,
      poolCode: 'POOL-OPS-01',
      name: 'Plant Operations & Governance Pool',
      department: 'Operations & MRP',
      shift: 'General Shift (09:00–18:00)',
      organizationId: 'ALL',
      assignedAreas: ['Daily Operations', 'MFR & BOM', 'Warehouses & POs', 'Admin Approvals', 'Worker Pools'],
      assignedLocations: ['WH01', 'WH02'],
      supervisorEmployeeId: 'EMP-001',
      memberEmployeeIds: ['EMP-001', 'MGR-102'],
      dailyTaskTarget: 20,
      status: 'Active',
      notes: 'Primary plant planning, MFR scaling, procurement & approval supervision pool.',
    },
    {
      ownerId: uid,
      workspaceId: wsId,
      poolCode: 'POOL-QA-01',
      name: 'QA Inspection & Audit Pool',
      department: 'Quality Assurance',
      shift: 'Shift A (07:00–15:30)',
      organizationId,
      assignedAreas: ['RM Inventory', 'Forecast & Alerts', 'Reports & Exports', 'Audit Trail'],
      assignedLocations: ['WH01', 'WH02'],
      supervisorEmployeeId: 'QA-204',
      memberEmployeeIds: ['QA-204', 'VWR-410'],
      dailyTaskTarget: 15,
      status: 'Active',
      notes: 'Undertest sampling, QC release verification, retest monitoring, and compliance audits.',
    },
    {
      ownerId: uid,
      workspaceId: wsId,
      poolCode: 'POOL-STR-01',
      name: 'Store 1 Receiving & Floor Pool',
      department: 'Warehouse & Dispensing',
      shift: 'Shift B (14:00–22:00)',
      organizationId,
      assignedAreas: ['RM Inventory', 'Mobile Floor', 'Reports & Exports'],
      assignedLocations: ['WH01'],
      supervisorEmployeeId: 'MGR-102',
      memberEmployeeIds: ['OPR-308'],
      dailyTaskTarget: 25,
      status: 'Active',
      notes: 'Challan quarantine receipts, barcode floor scans, and batch dispensing picks.',
    },
  ];
}

export function computeRolePermissions(staff: AllowedUserDoc | null): RolePermissions {
  if (!staff) {
    return {
      canViewArea: () => false,
      canAccessLocation: () => false,
      canAccessGroup: () => false,
      canAccessOrganization: () => false,
      canRectifyData: false,
      canModifyHeaders: false,
      canApproveQc: false,
      canReceiveStock: false,
      canDeleteLot: false,
      canEditMfr: false,
      canCreatePo: false,
      canManageUsers: false,
      canProposeUserChanges: false,
      canApproveRequests: false,
      canManageWorkerPools: false,
      canSyncIntegrations: false,
      canViewAuditTrail: false,
      canExport: false,
    };
  }

  const roleMeta = ROLE_RIGHTS_SUMMARY[staff.role];
  const isAllAreas = staff.role === 'Admin' || staff.allowedAreas.includes('ALL');
  const isAllLocs = staff.role === 'Admin' || staff.allowedLocations.includes('ALL');
  const isAllGroups = staff.role === 'Admin' || staff.allowedGroups.includes('ALL');
  const isAllOrgs =
    staff.role === 'Admin' ||
    staff.organizationId === 'ALL' ||
    Boolean(staff.allowedOrganizations?.includes('ALL'));

  return {
    canViewArea: (area: string) => {
      if (isAllAreas) return true;
      if (staff.allowedAreas.includes(area)) return true;
      // Backward compatibility for existing staff records created before newer areas existed
      if (
        area === 'Reports & Exports' &&
        staff.allowedAreas.some((a) =>
          ['RM Inventory', 'MFR & BOM', 'Warehouses & POs', 'Forecast & Alerts', 'Audit Trail'].includes(a)
        )
      ) {
        return true;
      }
      if (
        (area === 'Admin Approvals' || area === 'Worker Pools') &&
        ['Admin', 'Manager', 'QA_Supervisor', 'Operator'].includes(staff.role)
      ) {
        return true;
      }
      if (
        area === 'Access Control' &&
        ['Manager', 'QA_Supervisor'].includes(staff.role) &&
        staff.allowedAreas.includes('Daily Operations')
      ) {
        return true;
      }
      return false;
    },
    canAccessLocation: (locationCodeOrId: string, locationName?: string) => {
      if (isAllLocs) return true;
      return staff.allowedLocations.some(
        (loc) =>
          loc === locationCodeOrId ||
          (locationName && locationName.toLowerCase().includes(loc.toLowerCase()))
      );
    },
    canAccessGroup: (subGroup: string, groupCode?: string) => {
      if (isAllGroups) return true;
      if (staff.allowedGroups.includes(subGroup)) return true;
      if (groupCode === 'A' && staff.allowedGroups.includes('API')) return true;
      if (groupCode === 'C' && staff.allowedGroups.includes('Colour')) return true;
      if (groupCode === 'E' && staff.allowedGroups.includes('Excipient')) return true;
      return false;
    },
    canAccessOrganization: (orgId: string) => {
      if (isAllOrgs) return true;
      const target = orgId.trim().toUpperCase();
      if (!target) return true;
      if (staff.organizationId && staff.organizationId.trim().toUpperCase() === target) {
        return true;
      }
      if (
        staff.allowedOrganizations &&
        staff.allowedOrganizations.some((o) => o.trim().toUpperCase() === target)
      ) {
        return true;
      }
      // Legacy accounts without any organizationId assigned fallback to active workspace org
      return !staff.organizationId && (!staff.allowedOrganizations || staff.allowedOrganizations.length === 0);
    },
    canRectifyData: staff.role === 'Admin' ? true : staff.canRectifyData && roleMeta.canRectifyDefault,
    canModifyHeaders: staff.role === 'Admin' ? true : staff.canModifyHeaders,
    canApproveQc: roleMeta.canApproveQc,
    canReceiveStock: roleMeta.canReceiveStock,
    canDeleteLot: roleMeta.canDeleteLot,
    canEditMfr: roleMeta.canEditMfr,
    canCreatePo: roleMeta.canCreatePo,
    canManageUsers: roleMeta.canManageUsers,
    canProposeUserChanges: ['Admin', 'Manager', 'QA_Supervisor'].includes(staff.role),
    canApproveRequests: staff.role === 'Admin',
    canManageWorkerPools: ['Admin', 'Manager', 'QA_Supervisor'].includes(staff.role),
    canSyncIntegrations:
      roleMeta.canSyncIntegrations &&
      (isAllAreas || staff.allowedAreas.includes('Shopify & QuickBooks')),
    canViewAuditTrail:
      staff.role === 'Admin' || isAllAreas || staff.allowedAreas.includes('Audit Trail'),
    canExport:
      isAllAreas ||
      staff.allowedAreas.includes('Reports & Exports') ||
      staff.allowedAreas.some((a) =>
        ['RM Inventory', 'MFR & BOM', 'Warehouses & POs', 'Forecast & Alerts', 'Audit Trail'].includes(a)
      ),
  };
}
