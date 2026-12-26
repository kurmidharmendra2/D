export type UomType = 'KG' | 'Ltr' | 'Unit';

export type MaterialSubGroup =
  | 'API'
  | 'Compensating Diluent'
  | 'Excipient'
  | 'Solvent'
  | 'Colour'
  | 'Coating';

export type FacilityType =
  | 'Main Plant'
  | 'Cold & Solvent Vault'
  | 'Fulfillment Hub'
  | 'Quarantine Annex';

export type SupplierCategory =
  | 'API'
  | 'Excipient'
  | 'Colour'
  | 'Solvent'
  | 'Coating'
  | 'Packaging';

export type PurchaseOrderStatus =
  | 'Draft'
  | 'Sent'
  | 'Quarantine Received'
  | 'Completed';

export type SyncSource =
  | 'Shopify'
  | 'QuickBooks'
  | 'EmailAlert'
  | 'Scanner'
  | 'Automation';

export interface WorkspaceDoc {
  id: string;
  ownerId: string;
  name: string;
  seeded: boolean;
  targetBatchSize: number;
  excessMarginPct: number;
  alertEmail: string;
  autoReorderEnabled: boolean;
  shopifyConnected: boolean;
  shopifyStoreUrl: string;
  quickbooksConnected: boolean;
  quickbooksCompany: string;
  lastSyncAt: string;
}

export interface WarehouseDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  code: string;
  name: string;
  location: string;
  facilityType: FacilityType;
  capacityUnits: number;
}

export interface SupplierDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  vendorCode: string;
  name: string;
  category: SupplierCategory;
  email: string;
  leadTimeDays: number;
  onTimeRate: number;
}

export interface MaterialLotDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  entityCode?: string;
  divisionCode?: string;
  storeCode?: string;
  materialType?: string;
  itemCode: string;
  controlNo: string;
  barcode: string;
  name: string;
  uom: UomType;
  groupName: string;
  groupCode?: string;
  subGroup: MaterialSubGroup;
  manufacturer: string;
  vendorCode: string;
  vendorName: string;
  warehouseId: string;
  materialSource?: string;
  docCode?: string;
  docDate?: string;
  batchDate?: string;
  expiryDate?: string;
  challanNo: string;
  challanDate: string;
  retestDate: string;
  retestPeriodDays: number;
  poRate: number;
  materialValue?: number;
  quarantineQty: number;
  undertestQty: number;
  approvedQty: number;
  holdQty: number;
  rejectedQty: number;
  rejectedOwnQty?: number;
  rejectedPartyQty?: number;
  rejectedIssuedQty?: number;
  minStock: number;
  reorderLevel: number;
  reserveQty: number;
  alternateCode: string;
  sourceCollection?: 'materials' | 'register';
}

export interface ApiPotencySlot {
  slot: string;
  apiRmCode: string;
  linkedDiluentCode: string;
  coaAssayPct: number;
  coaLodPct: number;
}

export interface BomLineItem {
  srNo: number;
  part: 'A' | 'B';
  rmCode: string;
  description: string;
  approvedSource: string;
  functionalCategory: string;
  qtyPerStandardBatch: number;
  uom: UomType;
  isSolid: boolean;
  isSolvent?: boolean;
}

export interface FormulaDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  productCode: string;
  productName: string;
  standardBatchSize: number;
  targetBatchSize: number;
  excessMarginPct: number;
  apiSlots: ApiPotencySlot[];
  bomItems: BomLineItem[];
}

export interface PurchaseOrderLine {
  itemCode: string;
  description: string;
  qty: number;
  uom: UomType;
  unitRate: number;
  lineTotal: number;
}

export interface PurchaseOrderDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  status: PurchaseOrderStatus;
  totalAmount: number;
  syncedToQuickBooks: boolean;
  items: PurchaseOrderLine[];
}

export interface SyncActivityLogDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  source: SyncSource;
  action: string;
  summary: string;
  status: 'Success' | 'Warning' | 'Error';
  createdAtText?: string;
}

export interface ComputedApiSlot extends ApiPotencySlot {
  apiName: string;
  diluentName: string;
  effectivePotencyPct: number;
  standardApiQty: number;
  actualApiQtyToDispense: number;
  netDiluentAdj: number;
  adjustedDiluentQtyToDispense: number;
}

export interface ComputedBomRow extends BomLineItem {
  qtyPerTabMg: number;
  qtyPer1000TabsG: number;
  actualBatchQty: number;
  grossOrderQty: number;
  releasedStockInHand: number;
  quarantineOnOrderStock: number;
  shortOrExcess: number;
  netPurchaseOrderQty: number;
}

export interface ShortageSummaryRow {
  itemCode: string;
  name: string;
  uom: UomType;
  plannedProducts: string[];
  requiredQty: number;
  availableReleasedQty: number;
  quarantineOnOrderQty: number;
  shortageOrExcess: number;
  alternateCode: string;
  daysOfCover: number;
}

export type StaffRole =
  | 'Admin'
  | 'Manager'
  | 'QA_Supervisor'
  | 'Operator'
  | 'Viewer';

export type OrganizationNature =
  | 'Pharma'
  | 'Manufacturing'
  | 'Service'
  | 'Operations'
  | 'Automobile'
  | 'Domestic'
  | 'IT'
  | 'Grocery'
  | 'Garments'
  | 'Electrical'
  | 'Government'
  | 'Custom';

export interface AllowedUserDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  employeeId: string;
  displayName: string;
  email: string;
  role: StaffRole;
  organizationId?: string;
  allowedOrganizations?: string[];
  allowedAreas: string[];
  allowedLocations: string[];
  allowedGroups: string[];
  canModifyHeaders: boolean;
  canRectifyData: boolean;
  status: 'Active' | 'Suspended';
}

export type AuditModule =
  | 'RM Inventory'
  | 'MFR & BOM'
  | 'Headers'
  | 'Warehouses & POs'
  | 'Access Control'
  | 'Worker Pools'
  | 'Admin Approvals'
  | 'System';

export type AuditActionType =
  | 'Rectification'
  | 'HeaderUpdate'
  | 'Create'
  | 'Delete'
  | 'QcRelease'
  | 'AccessChange'
  | 'RoleLogin'
  | 'PendingApproval'
  | 'ApprovalDecision';

export interface AuditChangeDiff {
  field: string;
  before: string;
  after: string;
}

export interface AuditTrailDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  actorUid: string;
  actorEmail: string;
  actorEmployeeId: string;
  actorName: string;
  actorRole: StaffRole;
  area: string;
  location: string;
  module: AuditModule;
  actionType: AuditActionType;
  entityType: string;
  entityId: string;
  entityLabel: string;
  reason: string;
  changes: AuditChangeDiff[];
  createdAtText?: string;
}

export interface HeaderColumnConfig {
  key: string;
  label: string;
  defaultLabel: string;
  visible: boolean;
}

export interface HeaderConfigDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  appTitle: string;
  workspaceSubtitle: string;
  entityHeaderLabel: string;
  divisionHeaderLabel: string;
  storeHeaderLabel: string;
  reportFooterNote: string;
  organizationNature?: OrganizationNature;
  organizationId?: string;
  requireAdminApprovalForData?: boolean;
  inventoryColumns: HeaderColumnConfig[];
  mfrColumns: HeaderColumnConfig[];
  updatedByEmployeeId: string;
  lastReason: string;
}

export interface WorkerPoolDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  poolCode: string;
  name: string;
  department: string;
  shift: string;
  organizationId: string;
  assignedAreas: string[];
  assignedLocations: string[];
  supervisorEmployeeId: string;
  memberEmployeeIds: string[];
  dailyTaskTarget: number;
  status: 'Active' | 'Paused';
  notes: string;
}

export type ApprovalCategory = 'UserGovernance' | 'WorkerPool' | 'OperationalData';

export type ApprovalOperation = 'Add' | 'Modify' | 'Delete';

export type ApprovalTargetCollection =
  | 'allowedUsers'
  | 'workerPools'
  | 'materials'
  | 'rmRegisters'
  | 'warehouses'
  | 'suppliers'
  | 'formulas'
  | 'purchaseOrders'
  | 'headerConfigs';

export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected';

export interface ApprovalRequestDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  requestCode: string;
  category: ApprovalCategory;
  operation: ApprovalOperation;
  targetCollection: ApprovalTargetCollection;
  targetDocId: string;
  targetLabel: string;
  organizationId: string;
  area: string;
  location: string;
  status: ApprovalStatus;
  requestedByUid: string;
  requestedByEmployeeId: string;
  requestedByName: string;
  requestedByRole: StaffRole;
  reason: string;
  changes: AuditChangeDiff[];
  payload: Record<string, unknown>;
  reviewedByEmployeeId: string;
  reviewedByName: string;
  reviewNote: string;
  reviewedAtText: string;
  createdAtText?: string;
}

export interface WorkerAnalyticsRow {
  employeeId: string;
  displayName: string;
  email: string;
  role: StaffRole;
  status: 'Active' | 'Suspended';
  organizationId: string;
  allowedLocations: string[];
  allowedAreas: string[];
  poolCodes: string[];
  poolNames: string[];
  totalActions: number;
  createsCount: number;
  modificationsCount: number;
  qcReleasesCount: number;
  deletionsCount: number;
  roleLoginsCount: number;
  requestsSubmitted: number;
  requestsApproved: number;
  requestsRejected: number;
  requestsPending: number;
  approvalRatePct: number;
  adminReviewsCompleted: number;
  targetPerDay: number;
  targetAttainmentPct: number;
  modulesTouched: string[];
  lastActiveText: string;
}

export interface WorkerPoolAnalyticsRow {
  poolId: string;
  poolCode: string;
  name: string;
  department: string;
  shift: string;
  organizationId: string;
  supervisorEmployeeId: string;
  assignedLocations: string[];
  status: 'Active' | 'Paused';
  memberCount: number;
  activeMemberCount: number;
  totalActions: number;
  modificationsCount: number;
  qcReleasesCount: number;
  requestsSubmitted: number;
  requestsApproved: number;
  requestsRejected: number;
  requestsPending: number;
  dailyTaskTarget: number;
  targetAttainmentPct: number;
}

export interface RolePermissions {
  canViewArea: (area: string) => boolean;
  canAccessLocation: (locationCodeOrId: string, locationName?: string) => boolean;
  canAccessGroup: (subGroup: string, groupCode?: string) => boolean;
  canAccessOrganization: (orgId: string) => boolean;
  canRectifyData: boolean;
  canModifyHeaders: boolean;
  canApproveQc: boolean;
  canReceiveStock: boolean;
  canDeleteLot: boolean;
  canEditMfr: boolean;
  canCreatePo: boolean;
  canManageUsers: boolean;
  canProposeUserChanges: boolean;
  canApproveRequests: boolean;
  canManageWorkerPools: boolean;
  canSyncIntegrations: boolean;
  canViewAuditTrail: boolean;
  canExport: boolean;
}
