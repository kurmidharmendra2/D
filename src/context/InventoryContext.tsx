import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from '../lib/firebase';
import { parseApiResponse } from '../utils/safeFetchJson';
import {
  HCQS_200_API_SLOTS,
  HCQS_200_BOM_ITEMS,
  ZERODOL_P_API_SLOTS,
  ZERODOL_P_BOM_ITEMS,
  type ReferenceCatalogItem,
} from '../data/referenceCatalog';
import { buildRmRegisterLots } from '../data/rmInventoryDataset';
import {
  buildDefaultAllowedUsers,
  buildDefaultHeaderConfig,
  buildDefaultWorkerPools,
  computeRolePermissions,
} from '../data/governanceDefaults';
import {
  buildColumnHeadersForNature,
  resolveOrganizationProfile,
  type OrganizationProfile,
} from '../data/organizationProfiles';
import { computeWorkerAnalytics } from '../utils/workerAnalytics';
import type {
  AllowedUserDoc,
  ApprovalCategory,
  ApprovalOperation,
  ApprovalRequestDoc,
  ApprovalTargetCollection,
  AuditActionType,
  AuditChangeDiff,
  AuditModule,
  AuditTrailDoc,
  FormulaDoc,
  HeaderConfigDoc,
  MaterialLotDoc,
  OrganizationNature,
  PurchaseOrderDoc,
  PurchaseOrderLine,
  PurchaseOrderStatus,
  RolePermissions,
  SupplierDoc,
  SyncActivityLogDoc,
  SyncSource,
  WarehouseDoc,
  WorkerAnalyticsRow,
  WorkerPoolAnalyticsRow,
  WorkerPoolDoc,
  WorkspaceDoc,
} from '../types/inventory';

interface InventoryContextValue {
  user: User | null;
  authReady: boolean;
  loadingData: boolean;
  workspace: WorkspaceDoc | null;
  warehouses: WarehouseDoc[];
  allWarehouses: WarehouseDoc[];
  suppliers: SupplierDoc[];
  materials: MaterialLotDoc[];
  allMaterials: MaterialLotDoc[];
  hasRegisterSheet: boolean;
  formulas: FormulaDoc[];
  purchaseOrders: PurchaseOrderDoc[];
  syncLogs: SyncActivityLogDoc[];
  allowedUsers: AllowedUserDoc[];
  activeStaffUser: AllowedUserDoc | null;
  permissions: RolePermissions;
  accessDeniedReason: string | null;
  orgMismatchReason: string | null;
  orgProfile: OrganizationProfile;
  organizationId: string;
  auditTrail: AuditTrailDoc[];
  headerConfig: HeaderConfigDoc | null;
  workerPools: WorkerPoolDoc[];
  allWorkerPools: WorkerPoolDoc[];
  approvalRequests: ApprovalRequestDoc[];
  pendingApprovalsCount: number;
  workerAnalytics: WorkerAnalyticsRow[];
  poolAnalytics: WorkerPoolAnalyticsRow[];
  toastMessage: { text: string; tone: 'success' | 'error' | 'info' } | null;
  clearToast: () => void;
  showToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  loginAsStaffProfile: (staffId: string, reason?: string) => Promise<void>;
  applyOrganizationProfile: (
    nature: OrganizationNature,
    organizationId: string,
    orgName?: string,
    reason?: string
  ) => Promise<boolean>;
  seedSampleWorkspace: () => Promise<void>;
  loadAttachedInventoryAndMfrs: () => Promise<void>;
  updateWorkspaceSettings: (patch: Partial<Omit<WorkspaceDoc, 'id' | 'ownerId'>>) => Promise<void>;
  addWarehouse: (input: Omit<WarehouseDoc, 'id' | 'ownerId' | 'workspaceId'>) => Promise<void>;
  addSupplier: (input: Omit<SupplierDoc, 'id' | 'ownerId' | 'workspaceId'>) => Promise<void>;
  addMaterialLot: (input: Omit<MaterialLotDoc, 'id' | 'ownerId' | 'workspaceId'>) => Promise<void>;
  importFromCatalog: (item: ReferenceCatalogItem, warehouseId: string) => Promise<void>;
  updateMaterialQc: (
    lotId: string,
    patch: Partial<
      Pick<
        MaterialLotDoc,
        | 'quarantineQty'
        | 'undertestQty'
        | 'approvedQty'
        | 'holdQty'
        | 'rejectedQty'
        | 'reserveQty'
        | 'warehouseId'
      >
    >,
    reason?: string
  ) => Promise<void>;
  rectifyMaterialLot: (
    lotId: string,
    patch: Partial<Omit<MaterialLotDoc, 'id' | 'ownerId' | 'workspaceId'>>,
    reason: string
  ) => Promise<boolean>;
  deleteMaterialLot: (lotId: string, reason?: string) => Promise<void>;
  updateFormula: (formulaId: string, patch: Partial<Omit<FormulaDoc, 'id' | 'ownerId' | 'workspaceId'>>) => Promise<void>;
  rectifyFormula: (
    formulaId: string,
    patch: Partial<Omit<FormulaDoc, 'id' | 'ownerId' | 'workspaceId'>>,
    reason: string,
    explicitChanges?: AuditChangeDiff[]
  ) => Promise<boolean>;
  createFormula: (input: Omit<FormulaDoc, 'id' | 'ownerId' | 'workspaceId'>) => Promise<void>;
  createPurchaseOrder: (input: {
    supplierId: string;
    supplierName: string;
    warehouseId: string;
    items: PurchaseOrderLine[];
  }) => Promise<void>;
  advancePurchaseOrderStatus: (po: PurchaseOrderDoc, nextStatus: PurchaseOrderStatus) => Promise<void>;
  syncShopify: () => Promise<void>;
  syncQuickBooks: () => Promise<void>;
  sendUrgentReorderEmail: (
    recipient: string,
    shortages: Array<{ itemCode: string; name: string; netPurchaseQty: number; uom: string }>,
    expiringLots: Array<{ itemCode: string; controlNo: string; retestDate: string }>
  ) => Promise<{ mailtoUrl: string; previewText: string } | null>;
  logActivity: (
    source: SyncSource,
    action: string,
    summary: string,
    status?: 'Success' | 'Warning' | 'Error'
  ) => Promise<void>;
  addAllowedUser: (
    input: Omit<AllowedUserDoc, 'id' | 'ownerId' | 'workspaceId'>,
    reason: string,
    options?: { queueForReview?: boolean }
  ) => Promise<boolean>;
  updateAllowedUser: (
    accessId: string,
    patch: Partial<Omit<AllowedUserDoc, 'id' | 'ownerId' | 'workspaceId'>>,
    reason: string,
    options?: { queueForReview?: boolean }
  ) => Promise<boolean>;
  removeAllowedUser: (
    accessId: string,
    reason: string,
    options?: { queueForReview?: boolean }
  ) => Promise<boolean>;
  createWorkerPool: (
    input: Omit<WorkerPoolDoc, 'id' | 'ownerId' | 'workspaceId'>,
    reason?: string
  ) => Promise<boolean>;
  updateWorkerPool: (
    poolId: string,
    patch: Partial<Omit<WorkerPoolDoc, 'id' | 'ownerId' | 'workspaceId'>>,
    reason: string
  ) => Promise<boolean>;
  deleteWorkerPool: (poolId: string, reason: string) => Promise<boolean>;
  approveRequest: (requestId: string, reviewNote?: string) => Promise<boolean>;
  rejectRequest: (requestId: string, reviewNote: string) => Promise<boolean>;
  updateHeaderConfig: (
    patch: Partial<Omit<HeaderConfigDoc, 'id' | 'ownerId' | 'workspaceId'>>,
    reason: string
  ) => Promise<boolean>;
}

const InventoryContext = createContext<InventoryContextValue | null>(null);

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

function clampStr(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    });
    return out as T;
  }
  return value;
}

function cleanText(value?: string | null): string {
  return String(value ?? '').trim();
}

function sanitizeLot(lot: MaterialLotDoc): MaterialLotDoc {
  return {
    ...lot,
    manufacturer: cleanText(lot.manufacturer),
    vendorName: cleanText(lot.vendorName),
  };
}

export const InventoryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(false);

  const [workspace, setWorkspace] = useState<WorkspaceDoc | null>(null);
  const [allWarehouses, setAllWarehouses] = useState<WarehouseDoc[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDoc[]>([]);
  const [docMaterials, setDocMaterials] = useState<MaterialLotDoc[]>([]);
  const [registerLots, setRegisterLots] = useState<MaterialLotDoc[]>([]);
  const [hasRegisterSheet, setHasRegisterSheet] = useState(false);
  const [formulas, setFormulas] = useState<FormulaDoc[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderDoc[]>([]);
  const [syncLogs, setSyncLogs] = useState<SyncActivityLogDoc[]>([]);
  const [allowedUsers, setAllowedUsers] = useState<AllowedUserDoc[]>([]);
  const [auditTrail, setAuditTrail] = useState<AuditTrailDoc[]>([]);
  const [headerConfig, setHeaderConfig] = useState<HeaderConfigDoc | null>(null);
  const [allWorkerPools, setAllWorkerPools] = useState<WorkerPoolDoc[]>([]);
  const [allApprovalRequests, setAllApprovalRequests] = useState<ApprovalRequestDoc[]>([]);
  const [activeStaffId, setActiveStaffId] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    tone: 'success' | 'error' | 'info';
  } | null>(null);

  const allMaterials = useMemo(
    () => [...registerLots, ...docMaterials],
    [registerLots, docMaterials]
  );

  const showToast = (text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setToastMessage({ text, tone });
  };

  const clearToast = () => setToastMessage(null);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 4500);
    return () => clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setWorkspace(null);
        setAllWarehouses([]);
        setSuppliers([]);
        setDocMaterials([]);
        setRegisterLots([]);
        setHasRegisterSheet(false);
        setFormulas([]);
        setPurchaseOrders([]);
        setSyncLogs([]);
        setAllowedUsers([]);
        setAuditTrail([]);
        setHeaderConfig(null);
        setAllWorkerPools([]);
        setAllApprovalRequests([]);
        setActiveStaffId('');
        return;
      }

      setLoadingData(true);
      const uid = nextUser.uid;
      const wsId = `ws_${uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
      const hdrId = `hdr_${uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
      const savedStaff = localStorage.getItem(`dharmendra_staff_${uid}`) || '';
      if (savedStaff) setActiveStaffId(savedStaff);

      try {
        const userRef = doc(db, 'users', uid);
        const userSnap = await getDoc(userRef);
        if (!userSnap.exists()) {
          await setDoc(userRef, {
            uid,
            displayName: clampStr(nextUser.displayName || 'Operations Manager', 120),
            role: 'manager',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const privRef = doc(db, 'users', uid, 'private', 'info');
        const privSnap = await getDoc(privRef);
        if (!privSnap.exists() && nextUser.email) {
          await setDoc(privRef, {
            uid,
            email: clampStr(nextUser.email, 200),
            updatedAt: serverTimestamp(),
          });
        }

        const wsRef = doc(db, 'workspaces', wsId);
        const wsSnap = await getDoc(wsRef);
        if (!wsSnap.exists()) {
          await setDoc(wsRef, {
            ownerId: uid,
            name: 'Dewas Plant — Entity 183 / Division F',
            seeded: false,
            targetBatchSize: 10500000,
            excessMarginPct: 3,
            alertEmail: clampStr(nextUser.email || '', 200),
            autoReorderEnabled: true,
            shopifyConnected: true,
            shopifyStoreUrl: 'medcore-formulations.myshopify.com',
            quickbooksConnected: true,
            quickbooksCompany: 'MedCore Formulations Pvt. Ltd.',
            lastSyncAt: new Date().toISOString(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const hdrRef = doc(db, 'headerConfigs', hdrId);
        const hdrSnap = await getDoc(hdrRef);
        if (!hdrSnap.exists()) {
          const defHdr = buildDefaultHeaderConfig(uid, wsId);
          await setDoc(hdrRef, {
            ...defHdr,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `workspaces/${wsId}`);
      } finally {
        setLoadingData(false);
      }
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;
    const wsId = `ws_${uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
    const regId = `reg_${uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
    const hdrId = `hdr_${uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');

    const unsubWs = onSnapshot(
      doc(db, 'workspaces', wsId),
      (snap) => {
        if (snap.exists()) {
          setWorkspace({ id: snap.id, ...(snap.data() as Omit<WorkspaceDoc, 'id'>) });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `workspaces/${wsId}`)
    );

    const unsubHdr = onSnapshot(
      doc(db, 'headerConfigs', hdrId),
      (snap) => {
        if (snap.exists()) {
          setHeaderConfig({ id: snap.id, ...(snap.data() as Omit<HeaderConfigDoc, 'id'>) });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `headerConfigs/${hdrId}`)
    );

    const unsubReg = onSnapshot(
      doc(db, 'rmRegisters', regId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { lots?: MaterialLotDoc[] };
          setRegisterLots(Array.isArray(data.lots) ? data.lots.map(sanitizeLot) : []);
          setHasRegisterSheet(true);
        } else {
          setRegisterLots([]);
          setHasRegisterSheet(false);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `rmRegisters/${regId}`)
    );

    const unsubWh = onSnapshot(
      query(collection(db, 'warehouses'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setAllWarehouses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WarehouseDoc, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'warehouses')
    );

    const unsubSup = onSnapshot(
      query(collection(db, 'suppliers'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setSuppliers(
          snap.docs.map((d) => {
            const raw = d.data() as Omit<SupplierDoc, 'id'>;
            return {
              id: d.id,
              ...raw,
              name: cleanText(raw.name),
              email: cleanText(raw.email),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'suppliers')
    );

    const unsubMat = onSnapshot(
      query(collection(db, 'materials'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        setDocMaterials(
          snap.docs.map((d) =>
            sanitizeLot({
              id: d.id,
              ...(d.data() as Omit<MaterialLotDoc, 'id'>),
              sourceCollection: 'materials',
            })
          )
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'materials')
    );

    const unsubForm = onSnapshot(
      query(collection(db, 'formulas'), where('ownerId', '==', uid), limit(25)),
      (snap) => {
        setFormulas(
          snap.docs.map((d) => {
            const raw = d.data() as Omit<FormulaDoc, 'id'>;
            return {
              id: d.id,
              ...raw,
              bomItems: (raw.bomItems ?? []).map((b) => ({
                ...b,
                approvedSource: cleanText(b.approvedSource),
              })),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'formulas')
    );

    const unsubPo = onSnapshot(
      query(collection(db, 'purchaseOrders'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setPurchaseOrders(
          snap.docs.map((d) => {
            const raw = d.data() as Omit<PurchaseOrderDoc, 'id'>;
            return {
              id: d.id,
              ...raw,
              supplierName: cleanText(raw.supplierName),
              items: (raw.items ?? []).map((item) => ({
                ...item,
                description: cleanText(item.description),
              })),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'purchaseOrders')
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'syncLogs'), where('ownerId', '==', uid), limit(40)),
      (snap) => {
        setSyncLogs(
          snap.docs.map((d) => {
            const raw = d.data() as Omit<SyncActivityLogDoc, 'id'> & { createdAt?: { toDate?: () => Date } };
            return {
              id: d.id,
              ownerId: raw.ownerId,
              workspaceId: raw.workspaceId,
              source: raw.source,
              action: cleanText(raw.action),
              summary: cleanText(raw.summary),
              status: raw.status,
              createdAtText: raw.createdAt?.toDate ? raw.createdAt.toDate().toLocaleString() : 'Just now',
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'syncLogs')
    );

    const unsubAllowed = onSnapshot(
      query(collection(db, 'allowedUsers'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const docs = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AllowedUserDoc, 'id'>),
        }));
        setAllowedUsers(docs);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'allowedUsers')
    );

    const unsubAudit = onSnapshot(
      query(collection(db, 'auditTrail'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => {
          const raw = d.data() as Omit<AuditTrailDoc, 'id'> & {
            createdAt?: { toMillis?: () => number; toDate?: () => Date };
          };
          return {
            ...raw,
            id: d.id,
            createdAtText: raw.createdAt?.toDate ? raw.createdAt.toDate().toLocaleString() : 'Just now',
            _ms: raw.createdAt?.toMillis ? raw.createdAt.toMillis() : Date.now(),
          };
        });
        list.sort((a, b) => b._ms - a._ms);
        setAuditTrail(list.map(({ _ms: _ignored, ...rest }) => rest));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'auditTrail')
    );

    const unsubPools = onSnapshot(
      query(collection(db, 'workerPools'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setAllWorkerPools(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerPoolDoc, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'workerPools')
    );

    const unsubApprovals = onSnapshot(
      query(collection(db, 'approvalRequests'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => {
          const raw = d.data() as Omit<ApprovalRequestDoc, 'id'> & {
            createdAt?: { toMillis?: () => number; toDate?: () => Date };
          };
          return {
            ...raw,
            id: d.id,
            createdAtText: raw.createdAt?.toDate ? raw.createdAt.toDate().toLocaleString() : 'Just now',
            _ms: raw.createdAt?.toMillis ? raw.createdAt.toMillis() : Date.now(),
          };
        });
        list.sort((a, b) => b._ms - a._ms);
        setAllApprovalRequests(list.map(({ _ms: _ignored, ...rest }) => rest));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'approvalRequests')
    );

    return () => {
      unsubWs();
      unsubHdr();
      unsubReg();
      unsubWh();
      unsubSup();
      unsubMat();
      unsubForm();
      unsubPo();
      unsubLogs();
      unsubAllowed();
      unsubAudit();
      unsubPools();
      unsubApprovals();
    };
  }, [authReady, user]);

  // Seed default role profiles once workspace loads if none exist yet
  useEffect(() => {
    if (!authReady || !user || !workspace) return;
    if (allowedUsers.length > 0) return;

    const uid = user.uid;
    const flagKey = `dharmendra_rbac_seeded_${uid}`;
    if (localStorage.getItem(flagKey) === '1') return;
    localStorage.setItem(flagKey, '1');

    const defaults = buildDefaultAllowedUsers(
      uid,
      workspace.id,
      user.email || 'admin@enterprise-erp.local',
      user.displayName || 'Workspace Admin'
    );
    const batch = writeBatch(db);
    defaults.forEach((entry, idx) => {
      const id = `usr_${uid.slice(0, 10)}_${idx + 1}`.replace(/[^a-zA-Z0-9_\-]/g, '');
      batch.set(doc(db, 'allowedUsers', id), {
        ...entry,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    void batch.commit().catch(() => {
      localStorage.removeItem(flagKey);
    });
  }, [authReady, user, workspace, allowedUsers.length]);

  // Seed default worker pools once workspace loads if none exist yet
  useEffect(() => {
    if (!authReady || !user || !workspace) return;
    if (allWorkerPools.length > 0) return;

    const uid = user.uid;
    const flagKey = `dharmendra_pools_seeded_${uid}`;
    if (localStorage.getItem(flagKey) === '1') return;
    localStorage.setItem(flagKey, '1');

    const orgId = headerConfig?.organizationId || 'ORG-PH-183';
    const defaults = buildDefaultWorkerPools(uid, workspace.id, orgId);
    const batch = writeBatch(db);
    defaults.forEach((entry, idx) => {
      const id = `pool_${uid.slice(0, 10)}_${idx + 1}`.replace(/[^a-zA-Z0-9_\-]/g, '');
      batch.set(doc(db, 'workerPools', id), {
        ...entry,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    void batch.commit().catch(() => {
      localStorage.removeItem(flagKey);
    });
  }, [authReady, user, workspace, allWorkerPools.length, headerConfig?.organizationId]);

  const activeStaffUser = useMemo<AllowedUserDoc | null>(() => {
    if (!user) return null;
    if (allowedUsers.length === 0) {
      return {
        id: 'root_admin',
        ownerId: user.uid,
        workspaceId: workspace?.id ?? `ws_${user.uid}`,
        employeeId: 'EMP-001',
        displayName: user.displayName || 'Workspace Admin',
        email: user.email || 'admin@enterprise-erp.local',
        role: 'Admin',
        allowedAreas: ['ALL'],
        allowedLocations: ['ALL'],
        allowedGroups: ['ALL'],
        canModifyHeaders: true,
        canRectifyData: true,
        status: 'Active',
      };
    }

    const byChosen = allowedUsers.find((u) => u.id === activeStaffId && u.status === 'Active');
    if (byChosen) return byChosen;

    const byEmail = allowedUsers.find(
      (u) => u.email.toLowerCase() === (user.email || '').toLowerCase() && u.status === 'Active'
    );
    if (byEmail) return byEmail;

    const firstAdmin = allowedUsers.find((u) => u.role === 'Admin' && u.status === 'Active');
    if (firstAdmin && workspace?.ownerId === user.uid) {
      return firstAdmin;
    }

    return null;
  }, [user, allowedUsers, activeStaffId, workspace]);

  const accessDeniedReason = useMemo<string | null>(() => {
    if (!user || loadingData || allowedUsers.length === 0) return null;
    if (workspace?.ownerId === user.uid) return null;
    const match = allowedUsers.find(
      (u) => u.email.toLowerCase() === (user.email || '').toLowerCase()
    );
    if (!match && workspace?.ownerId !== user.uid) {
      return `Account ${user.email || user.uid} is not in the authorized staff list for this workspace.`;
    }
    if (match && match.status === 'Suspended') {
      return `Staff ID ${match.employeeId} (${match.email}) is currently suspended by Admin.`;
    }
    return null;
  }, [user, loadingData, allowedUsers, workspace]);

  const permissions = useMemo(
    () => computeRolePermissions(activeStaffUser),
    [activeStaffUser]
  );

  const orgProfile = useMemo(
    () => resolveOrganizationProfile(headerConfig?.organizationNature),
    [headerConfig?.organizationNature]
  );

  const organizationId = useMemo(
    () => headerConfig?.organizationId || orgProfile.defaultOrgId,
    [headerConfig?.organizationId, orgProfile.defaultOrgId]
  );

  const orgMismatchReason = useMemo<string | null>(() => {
    if (!activeStaffUser) return null;
    if (permissions.canAccessOrganization(organizationId)) return null;
    const assigned =
      activeStaffUser.organizationId ||
      activeStaffUser.allowedOrganizations?.join(', ') ||
      'Unassigned';
    return `Data view restricted: Staff ID ${activeStaffUser.employeeId} (${activeStaffUser.displayName}) is permitted only for Organization ${assigned}. Active workspace is ${organizationId} (${orgProfile.shortLabel}).`;
  }, [activeStaffUser, permissions, organizationId, orgProfile.shortLabel]);

  // Scope all operational views strictly by active user's Organization ID, allowedAreas, allowedLocations & allowedGroups
  const warehouses = useMemo(() => {
    if (orgMismatchReason) return [];
    return allWarehouses.filter(
      (w) => permissions.canAccessLocation(w.code, w.name) || permissions.canAccessLocation(w.id)
    );
  }, [orgMismatchReason, allWarehouses, permissions]);

  const warehouseLookup = useMemo(() => {
    const map = new Map<string, WarehouseDoc>();
    allWarehouses.forEach((w) => map.set(w.id, w));
    return map;
  }, [allWarehouses]);

  const materials = useMemo(() => {
    if (orgMismatchReason) return [];
    const canViewStockData =
      permissions.canViewArea('RM Inventory') ||
      permissions.canViewArea('Mobile Floor') ||
      permissions.canViewArea('MFR & BOM') ||
      permissions.canViewArea('Forecast & Alerts') ||
      permissions.canViewArea('Warehouses & POs') ||
      permissions.canViewArea('Daily Operations');
    if (!canViewStockData) return [];
    return allMaterials.filter((m) => {
      const wh = warehouseLookup.get(m.warehouseId);
      const locOk =
        permissions.canAccessLocation(m.warehouseId) ||
        (wh ? permissions.canAccessLocation(wh.code, wh.name) : false);
      const groupOk = permissions.canAccessGroup(m.subGroup, m.groupCode);
      return locOk && groupOk;
    });
  }, [orgMismatchReason, allMaterials, warehouseLookup, permissions]);

  const scopedFormulas = useMemo(() => {
    if (orgMismatchReason) return [];
    if (
      !permissions.canViewArea('MFR & BOM') &&
      !permissions.canViewArea('Forecast & Alerts') &&
      !permissions.canViewArea('Daily Operations')
    ) {
      return [];
    }
    return formulas;
  }, [orgMismatchReason, formulas, permissions]);

  const scopedSuppliers = useMemo(() => {
    if (orgMismatchReason) return [];
    if (
      !permissions.canViewArea('Warehouses & POs') &&
      !permissions.canViewArea('RM Inventory') &&
      !permissions.canViewArea('MFR & BOM')
    ) {
      return [];
    }
    return suppliers;
  }, [orgMismatchReason, suppliers, permissions]);

  const scopedPurchaseOrders = useMemo(() => {
    if (orgMismatchReason) return [];
    if (!permissions.canViewArea('Warehouses & POs') && !permissions.canViewArea('Daily Operations')) {
      return [];
    }
    return purchaseOrders.filter((po) => {
      const wh = warehouseLookup.get(po.warehouseId);
      return (
        permissions.canAccessLocation(po.warehouseId) ||
        (wh ? permissions.canAccessLocation(wh.code, wh.name) : false)
      );
    });
  }, [orgMismatchReason, purchaseOrders, warehouseLookup, permissions]);

  const scopedSyncLogs = useMemo(() => {
    if (orgMismatchReason) return [];
    if (!permissions.canViewArea('Shopify & QuickBooks') && !permissions.canViewArea('Warehouses & POs')) {
      return [];
    }
    return syncLogs;
  }, [orgMismatchReason, syncLogs, permissions]);

  const scopedAuditTrail = useMemo(() => {
    if (orgMismatchReason) return [];
    if (!permissions.canViewAuditTrail) return [];
    if (activeStaffUser?.role === 'Admin' || activeStaffUser?.allowedAreas.includes('ALL')) {
      return auditTrail;
    }
    return auditTrail.filter((entry) => {
      const areaOk =
        entry.area === 'ALL' ||
        permissions.canViewArea(entry.area) ||
        permissions.canViewArea(entry.module);
      const locOk =
        entry.location === 'ALL' ||
        entry.location
          .split(',')
          .some((part) => permissions.canAccessLocation(part.trim(), entry.location));
      return areaOk && locOk;
    });
  }, [orgMismatchReason, auditTrail, activeStaffUser, permissions]);

  const workerPools = useMemo(() => {
    if (orgMismatchReason) return [];
    if (!permissions.canViewArea('Worker Pools') && activeStaffUser?.role !== 'Admin') return [];
    if (activeStaffUser?.role === 'Admin') return allWorkerPools;
    return allWorkerPools.filter((pool) => {
      const orgOk =
        pool.organizationId === 'ALL' ||
        pool.organizationId.trim().toUpperCase() === organizationId.trim().toUpperCase() ||
        permissions.canAccessOrganization(pool.organizationId);
      const isMemberOrSup =
        Boolean(activeStaffUser?.employeeId) &&
        (pool.memberEmployeeIds.includes(activeStaffUser!.employeeId) ||
          pool.supervisorEmployeeId === activeStaffUser!.employeeId);
      const locOk =
        pool.assignedLocations.includes('ALL') ||
        pool.assignedLocations.some((l) => permissions.canAccessLocation(l));
      return (orgOk && locOk) || isMemberOrSup;
    });
  }, [orgMismatchReason, allWorkerPools, permissions, activeStaffUser, organizationId]);

  const approvalRequests = useMemo(() => {
    if (orgMismatchReason) return [];
    if (activeStaffUser?.role === 'Admin') return allApprovalRequests;
    if (!permissions.canViewArea('Admin Approvals')) return [];
    return allApprovalRequests.filter(
      (req) =>
        req.requestedByEmployeeId === activeStaffUser?.employeeId ||
        req.organizationId === 'ALL' ||
        permissions.canAccessOrganization(req.organizationId)
    );
  }, [orgMismatchReason, allApprovalRequests, activeStaffUser, permissions]);

  const pendingApprovalsCount = useMemo(
    () => approvalRequests.filter((r) => r.status === 'Pending').length,
    [approvalRequests]
  );

  const { workerAnalytics, poolAnalytics } = useMemo(() => {
    if (orgMismatchReason) {
      return { workerAnalytics: [] as WorkerAnalyticsRow[], poolAnalytics: [] as WorkerPoolAnalyticsRow[] };
    }
    const scopedUsers =
      activeStaffUser?.role === 'Admin'
        ? allowedUsers
        : allowedUsers.filter(
            (u) =>
              u.id === activeStaffUser?.id ||
              u.organizationId === 'ALL' ||
              permissions.canAccessOrganization(u.organizationId || organizationId) ||
              Boolean(u.allowedOrganizations?.includes(organizationId))
          );
    const analyticsAudit = activeStaffUser?.role === 'Admin' ? auditTrail : scopedAuditTrail;
    const computed = computeWorkerAnalytics({
      users: scopedUsers,
      pools: workerPools,
      auditTrail: analyticsAudit,
      approvalRequests,
    });
    return {
      workerAnalytics: computed.workerRows,
      poolAnalytics: computed.poolRows,
    };
  }, [
    orgMismatchReason,
    activeStaffUser,
    allowedUsers,
    permissions,
    organizationId,
    workerPools,
    auditTrail,
    scopedAuditTrail,
    approvalRequests,
  ]);

  const writeAuditEntry = async (input: {
    area: string;
    location: string;
    module: AuditModule;
    actionType: AuditActionType;
    entityType: string;
    entityId: string;
    entityLabel: string;
    reason: string;
    changes: AuditChangeDiff[];
  }) => {
    if (!user || !workspace || !activeStaffUser) return;
    const id = makeId('aud');
    const cleanChanges = input.changes.slice(0, 30).map((c) => ({
      field: clampStr(c.field, 64),
      before: clampStr(c.before, 120),
      after: clampStr(c.after, 120),
    }));
    try {
      await setDoc(doc(db, 'auditTrail', id), {
        ownerId: user.uid,
        workspaceId: workspace.id,
        actorUid: user.uid,
        actorEmail: clampStr(user.email || activeStaffUser.email, 200),
        actorEmployeeId: clampStr(activeStaffUser.employeeId, 32),
        actorName: clampStr(activeStaffUser.displayName, 120),
        actorRole: activeStaffUser.role,
        area: clampStr(input.area, 80) || 'Operations',
        location: clampStr(input.location, 120) || 'ALL',
        module: input.module,
        actionType: input.actionType,
        entityType: clampStr(input.entityType, 64),
        entityId: clampStr(input.entityId, 128),
        entityLabel: clampStr(input.entityLabel, 200),
        reason: clampStr(input.reason, 400) || 'Operational action',
        changes: cleanChanges,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `auditTrail/${id}`);
    }
  };

  const loginAsStaffProfile = async (staffId: string, reason = 'Staff session switch') => {
    const target = allowedUsers.find((u) => u.id === staffId && u.status === 'Active');
    if (!target || !user) {
      showToast('Selected staff profile is inactive or unavailable.', 'error');
      return;
    }
    const prevLabel = activeStaffUser
      ? `${activeStaffUser.employeeId} (${activeStaffUser.role})`
      : 'None';
    setActiveStaffId(target.id);
    localStorage.setItem(`dharmendra_staff_${user.uid}`, target.id);

    if (workspace) {
      const id = makeId('aud');
      try {
        await setDoc(doc(db, 'auditTrail', id), {
          ownerId: user.uid,
          workspaceId: workspace.id,
          actorUid: user.uid,
          actorEmail: clampStr(user.email || target.email, 200),
          actorEmployeeId: clampStr(target.employeeId, 32),
          actorName: clampStr(target.displayName, 120),
          actorRole: target.role,
          area: clampStr(target.allowedAreas.join(', ') || 'ALL', 80),
          location: clampStr(target.allowedLocations.join(', ') || 'ALL', 120),
          module: 'Access Control',
          actionType: 'RoleLogin',
          entityType: 'AllowedUser',
          entityId: target.id,
          entityLabel: `${target.employeeId} · ${target.displayName}`,
          reason: clampStr(reason, 400) || 'Staff role login',
          changes: [
            {
              field: 'activeSession',
              before: prevLabel,
              after: `${target.employeeId} (${target.role})`,
            },
          ],
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `auditTrail/${id}`);
      }
    }
    showToast(`Signed in as ${target.employeeId} · ${target.role}`, 'success');
  };

  const logActivity = async (
    source: SyncSource,
    action: string,
    summary: string,
    status: 'Success' | 'Warning' | 'Error' = 'Success'
  ) => {
    if (!user || !workspace) return;
    const id = makeId('log');
    try {
      await setDoc(doc(db, 'syncLogs', id), {
        ownerId: user.uid,
        workspaceId: workspace.id,
        source,
        action: clampStr(action, 120),
        summary: clampStr(summary, 400),
        status,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `syncLogs/${id}`);
    }
  };

  const seedSampleWorkspace = async () => {
    if (!user || !workspace) return;
    if (workspace.seeded && hasRegisterSheet) {
      showToast('Attached 41-lot RM register and MFRs are already loaded.', 'info');
      return;
    }

    const uid = user.uid;
    const wsId = workspace.id;
    const regId = `reg_${uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
    const wh1Id = allWarehouses[0]?.id ?? makeId('wh1');
    const wh2Id = allWarehouses[1]?.id ?? makeId('wh2');
    const sup1Id = makeId('sup1');
    const sup2Id = makeId('sup2');
    const formula1Id = makeId('mfr_zp');
    const formula2Id = makeId('mfr_hcqs');

    try {
      const batch = writeBatch(db);

      if (allWarehouses.length === 0) {
        batch.set(doc(db, 'warehouses', wh1Id), {
          ownerId: uid,
          workspaceId: wsId,
          code: 'WH01',
          name: 'Dewas Plant — Entity 183 Store 1 (Div F)',
          location: 'Dewas Industrial Area, Unit 183 · Store 1',
          facilityType: 'Main Plant',
          capacityUnits: 50000,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'warehouses', wh2Id), {
          ownerId: uid,
          workspaceId: wsId,
          code: 'WH02',
          name: 'API Cold & Solvent Vault',
          location: 'Unit 183 Annex, Temperature Controlled',
          facilityType: 'Cold & Solvent Vault',
          capacityUnits: 25000,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (suppliers.length === 0) {
        batch.set(doc(db, 'suppliers', sup1Id), {
          ownerId: uid,
          workspaceId: wsId,
          vendorCode: '141R',
          name: 'Shreeji Pharma Chem Ltd.',
          category: 'API',
          email: 'supply@shreejipharma-demo.example',
          leadTimeDays: 14,
          onTimeRate: 96,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'suppliers', sup2Id), {
          ownerId: uid,
          workspaceId: wsId,
          vendorCode: 'AP39',
          name: 'Amoli Organics (A Division)',
          category: 'API',
          email: 'orders@amoliorganics-demo.example',
          leadTimeDays: 10,
          onTimeRate: 97,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (!formulas.some((f) => f.productCode === 'MFR-ZERODOL-P-00')) {
        batch.set(doc(db, 'formulas', formula1Id), {
          ownerId: uid,
          workspaceId: wsId,
          productCode: 'MFR-ZERODOL-P-00',
          productName: 'Zerodol P Tablets (Aceclofenac IP 100 mg & Paracetamol IP 325 mg)',
          standardBatchSize: 1000000,
          targetBatchSize: 10500000,
          excessMarginPct: 3,
          apiSlots: ZERODOL_P_API_SLOTS,
          bomItems: ZERODOL_P_BOM_ITEMS,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (!formulas.some((f) => f.productCode === 'MFR-HCQS-200-00')) {
        batch.set(doc(db, 'formulas', formula2Id), {
          ownerId: uid,
          workspaceId: wsId,
          productCode: 'MFR-HCQS-200-00',
          productName: 'Hydroxychloroquine Sulphate Tablets IP 200 mg (HCQS 200 Tabs)',
          standardBatchSize: 1000000,
          targetBatchSize: 9000000,
          excessMarginPct: 10,
          apiSlots: HCQS_200_API_SLOTS,
          bomItems: HCQS_200_BOM_ITEMS,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const lots = buildRmRegisterLots(uid, wsId, wh1Id);
      const regRef = doc(db, 'rmRegisters', regId);
      const regSnap = await getDoc(regRef);
      if (regSnap.exists()) {
        batch.update(regRef, {
          lots,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(regRef, {
          ownerId: uid,
          workspaceId: wsId,
          lots,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.update(doc(db, 'workspaces', wsId), {
        seeded: true,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      await writeAuditEntry({
        area: 'System',
        location: 'WH01',
        module: 'System',
        actionType: 'Create',
        entityType: 'Workspace',
        entityId: wsId,
        entityLabel: '41-Lot RM Register + Zerodol P & HCQS 200 MFRs',
        reason: 'Initialized plant dataset',
        changes: [{ field: 'lotsSeeded', before: '0', after: String(lots.length) }],
      });
      showToast('Loaded 41-lot RM Inventory Register and MFRs (Zerodol P & HCQS 200).', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'seedSampleWorkspace');
    }
  };

  const loadAttachedInventoryAndMfrs = async () => {
    if (!user || !workspace) return;
    const uid = user.uid;
    const wsId = workspace.id;
    const regId = `reg_${uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
    const targetWhId = allWarehouses[0]?.id ?? makeId('wh1');

    try {
      const batch = writeBatch(db);

      if (allWarehouses.length === 0) {
        batch.set(doc(db, 'warehouses', targetWhId), {
          ownerId: uid,
          workspaceId: wsId,
          code: 'WH01',
          name: 'Dewas Plant — Entity 183 Store 1 (Div F)',
          location: 'Dewas Industrial Area, Unit 183 · Store 1',
          facilityType: 'Main Plant',
          capacityUnits: 50000,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (!formulas.some((f) => f.productCode === 'MFR-ZERODOL-P-00')) {
        batch.set(doc(db, 'formulas', makeId('mfr_zp')), {
          ownerId: uid,
          workspaceId: wsId,
          productCode: 'MFR-ZERODOL-P-00',
          productName: 'Zerodol P Tablets (Aceclofenac IP 100 mg & Paracetamol IP 325 mg)',
          standardBatchSize: 1000000,
          targetBatchSize: 10500000,
          excessMarginPct: 3,
          apiSlots: ZERODOL_P_API_SLOTS,
          bomItems: ZERODOL_P_BOM_ITEMS,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (!formulas.some((f) => f.productCode === 'MFR-HCQS-200-00')) {
        batch.set(doc(db, 'formulas', makeId('mfr_hcqs')), {
          ownerId: uid,
          workspaceId: wsId,
          productCode: 'MFR-HCQS-200-00',
          productName: 'Hydroxychloroquine Sulphate Tablets IP 200 mg (HCQS 200 Tabs)',
          standardBatchSize: 1000000,
          targetBatchSize: 9000000,
          excessMarginPct: 10,
          apiSlots: HCQS_200_API_SLOTS,
          bomItems: HCQS_200_BOM_ITEMS,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const lots = buildRmRegisterLots(uid, wsId, targetWhId);
      const regRef = doc(db, 'rmRegisters', regId);
      const regSnap = await getDoc(regRef);
      if (regSnap.exists()) {
        batch.update(regRef, {
          lots,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(regRef, {
          ownerId: uid,
          workspaceId: wsId,
          lots,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (!workspace.seeded) {
        batch.update(doc(db, 'workspaces', wsId), {
          seeded: true,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      await writeAuditEntry({
        area: 'RM Inventory',
        location: 'WH01',
        module: 'RM Inventory',
        actionType: 'Create',
        entityType: 'RmRegister',
        entityId: regId,
        entityLabel: '41-Lot RM Register Sync',
        reason: 'Synchronized attached 41-lot RM Register & MFR sheets',
        changes: [{ field: 'lotCount', before: String(registerLots.length), after: String(lots.length) }],
      });
      showToast('Synced 41-lot RM Register + Zerodol P & HCQS 200 MFRs.', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'loadAttachedInventoryAndMfrs');
    }
  };

  const updateWorkspaceSettings = async (patch: Partial<Omit<WorkspaceDoc, 'id' | 'ownerId'>>) => {
    if (!workspace) return;
    try {
      await updateDoc(doc(db, 'workspaces', workspace.id), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      showToast('Workspace settings saved.', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `workspaces/${workspace.id}`);
    }
  };

  const requiresDataApproval = Boolean(
    headerConfig?.requireAdminApprovalForData && activeStaffUser?.role !== 'Admin'
  );

  const makeApprovalCode = () =>
    `APR-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 899)}`;

  const enqueueApprovalRequest = async (input: {
    category: ApprovalCategory;
    operation: ApprovalOperation;
    targetCollection: ApprovalTargetCollection;
    targetDocId: string;
    targetLabel: string;
    organizationId?: string;
    area: string;
    location: string;
    reason: string;
    changes: AuditChangeDiff[];
    payload: Record<string, unknown>;
    auditModule: AuditModule;
  }): Promise<boolean> => {
    if (!user || !workspace || !activeStaffUser) return false;
    const id = makeId('apr');
    const requestCode = makeApprovalCode();
    const cleanChanges = input.changes.slice(0, 30).map((c) => ({
      field: clampStr(c.field, 64),
      before: clampStr(c.before, 120),
      after: clampStr(c.after, 120),
    }));
    const cleanPayload = stripUndefinedDeep(input.payload);
    try {
      await setDoc(doc(db, 'approvalRequests', id), {
        ownerId: user.uid,
        workspaceId: workspace.id,
        requestCode,
        category: input.category,
        operation: input.operation,
        targetCollection: input.targetCollection,
        targetDocId: clampStr(input.targetDocId, 128),
        targetLabel: clampStr(input.targetLabel, 200) || requestCode,
        organizationId: clampStr(input.organizationId || organizationId, 48) || 'ALL',
        area: clampStr(input.area, 80) || 'Operations',
        location: clampStr(input.location, 120) || 'ALL',
        status: 'Pending',
        requestedByUid: user.uid,
        requestedByEmployeeId: clampStr(activeStaffUser.employeeId, 32) || 'STAFF',
        requestedByName: clampStr(activeStaffUser.displayName, 120) || 'Staff User',
        requestedByRole: activeStaffUser.role,
        reason: clampStr(input.reason, 400) || 'Submitted for mandatory Admin approval',
        changes: cleanChanges,
        payload: cleanPayload,
        reviewedByEmployeeId: '',
        reviewedByName: '',
        reviewNote: '',
        reviewedAtText: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditEntry({
        area: input.area,
        location: input.location,
        module: input.auditModule,
        actionType: 'PendingApproval',
        entityType: input.targetCollection,
        entityId: id,
        entityLabel: `${requestCode} · ${input.targetLabel}`,
        reason: `[Pending Admin Approval] ${input.reason}`,
        changes: cleanChanges.length > 0 ? cleanChanges : [{ field: 'operation', before: '—', after: input.operation }],
      });
      showToast(
        `Submitted for Mandatory Admin Approval (${requestCode}).`,
        'info'
      );
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `approvalRequests/${id}`);
    }
  };

  const recordAdminApprovalEntry = async (input: {
    category: ApprovalCategory;
    operation: ApprovalOperation;
    targetCollection: ApprovalTargetCollection;
    targetDocId: string;
    targetLabel: string;
    organizationId?: string;
    area: string;
    location: string;
    reason: string;
    changes: AuditChangeDiff[];
    payload: Record<string, unknown>;
    reviewNote: string;
  }) => {
    if (!user || !workspace || !activeStaffUser) return;
    const id = makeId('apr');
    const requestCode = makeApprovalCode();
    const cleanChanges = input.changes.slice(0, 30).map((c) => ({
      field: clampStr(c.field, 64),
      before: clampStr(c.before, 120),
      after: clampStr(c.after, 120),
    }));
    try {
      await setDoc(doc(db, 'approvalRequests', id), {
        ownerId: user.uid,
        workspaceId: workspace.id,
        requestCode,
        category: input.category,
        operation: input.operation,
        targetCollection: input.targetCollection,
        targetDocId: clampStr(input.targetDocId, 128),
        targetLabel: clampStr(input.targetLabel, 200) || requestCode,
        organizationId: clampStr(input.organizationId || organizationId, 48) || 'ALL',
        area: clampStr(input.area, 80) || 'Access Control',
        location: clampStr(input.location, 120) || 'ALL',
        status: 'Approved',
        requestedByUid: user.uid,
        requestedByEmployeeId: clampStr(activeStaffUser.employeeId, 32) || 'EMP-001',
        requestedByName: clampStr(activeStaffUser.displayName, 120) || 'Admin',
        requestedByRole: activeStaffUser.role,
        reason: clampStr(input.reason, 400) || 'Admin-approved action',
        changes: cleanChanges,
        payload: stripUndefinedDeep(input.payload),
        reviewedByEmployeeId: clampStr(activeStaffUser.employeeId, 32) || 'EMP-001',
        reviewedByName: clampStr(activeStaffUser.displayName, 120) || 'Admin',
        reviewNote: clampStr(input.reviewNote, 400),
        reviewedAtText: new Date().toLocaleString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `approvalRequests/${id}`);
    }
  };

  const addWarehouse = async (input: Omit<WarehouseDoc, 'id' | 'ownerId' | 'workspaceId'>) => {
    if (!user || !workspace) return;
    if (!permissions.canEditMfr && !permissions.canManageUsers) {
      showToast('Current role cannot create new warehouse facilities.', 'error');
      return;
    }
    const id = makeId('wh');
    const cleanPayload = {
      code: clampStr(input.code, 32),
      name: clampStr(input.name, 120),
      location: clampStr(input.location, 160),
      facilityType: input.facilityType,
      capacityUnits: Math.max(0, Number(input.capacityUnits) || 0),
    };
    if (requiresDataApproval) {
      await enqueueApprovalRequest({
        category: 'OperationalData',
        operation: 'Add',
        targetCollection: 'warehouses',
        targetDocId: id,
        targetLabel: `${cleanPayload.code} · ${cleanPayload.name}`,
        area: 'Warehouses & POs',
        location: cleanPayload.code,
        reason: 'Requested new warehouse / location facility',
        changes: [{ field: 'location', before: '—', after: cleanPayload.location }],
        payload: cleanPayload,
        auditModule: 'Warehouses & POs',
      });
      return;
    }
    try {
      await setDoc(doc(db, 'warehouses', id), {
        ownerId: user.uid,
        workspaceId: workspace.id,
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditEntry({
        area: 'Warehouses & POs',
        location: input.code,
        module: 'Warehouses & POs',
        actionType: 'Create',
        entityType: 'Warehouse',
        entityId: id,
        entityLabel: `${input.code} · ${input.name}`,
        reason: 'Created new warehouse location',
        changes: [{ field: 'location', before: '—', after: input.location }],
      });
      showToast(`Warehouse ${input.code} created.`, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `warehouses/${id}`);
    }
  };

  const addSupplier = async (input: Omit<SupplierDoc, 'id' | 'ownerId' | 'workspaceId'>) => {
    if (!user || !workspace) return;
    if (!permissions.canCreatePo && !permissions.canManageUsers) {
      showToast('Current role cannot register vendors.', 'error');
      return;
    }
    const id = makeId('sup');
    const cleanPayload = {
      vendorCode: clampStr(input.vendorCode, 32),
      name: clampStr(input.name, 160),
      category: input.category,
      email: clampStr(input.email, 200),
      leadTimeDays: Math.max(0, Math.min(365, Number(input.leadTimeDays) || 7)),
      onTimeRate: Math.max(0, Math.min(100, Number(input.onTimeRate) || 95)),
    };
    if (requiresDataApproval) {
      await enqueueApprovalRequest({
        category: 'OperationalData',
        operation: 'Add',
        targetCollection: 'suppliers',
        targetDocId: id,
        targetLabel: `${cleanPayload.vendorCode} · ${cleanPayload.name}`,
        area: 'Warehouses & POs',
        location: activeStaffUser?.allowedLocations[0] || 'ALL',
        reason: 'Requested approved vendor registration',
        changes: [{ field: 'category', before: '—', after: cleanPayload.category }],
        payload: cleanPayload,
        auditModule: 'Warehouses & POs',
      });
      return;
    }
    try {
      await setDoc(doc(db, 'suppliers', id), {
        ownerId: user.uid,
        workspaceId: workspace.id,
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditEntry({
        area: 'Warehouses & POs',
        location: activeStaffUser?.allowedLocations[0] || 'ALL',
        module: 'Warehouses & POs',
        actionType: 'Create',
        entityType: 'Supplier',
        entityId: id,
        entityLabel: `${input.vendorCode} · ${input.name}`,
        reason: 'Registered approved vendor',
        changes: [{ field: 'category', before: '—', after: input.category }],
      });
      showToast(`Supplier ${input.name} added.`, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `suppliers/${id}`);
    }
  };

  const addMaterialLot = async (input: Omit<MaterialLotDoc, 'id' | 'ownerId' | 'workspaceId'>) => {
    if (!user || !workspace) return;
    if (!permissions.canReceiveStock && !permissions.canRectifyData) {
      showToast('Current role is read-only and cannot receive lots.', 'error');
      return;
    }
    const id = makeId('mat');
    const cleanPayload = {
      itemCode: clampStr(input.itemCode, 32),
      controlNo: clampStr(input.controlNo, 48),
      barcode: clampStr(input.barcode || input.controlNo || input.itemCode, 64),
      name: clampStr(input.name, 200),
      uom: input.uom,
      groupName: clampStr(input.groupName || 'RAW MATERIAL(S)', 64),
      subGroup: input.subGroup,
      manufacturer: clampStr(input.manufacturer, 160),
      vendorCode: clampStr(input.vendorCode, 32),
      vendorName: clampStr(input.vendorName, 160),
      warehouseId: input.warehouseId,
      challanNo: clampStr(input.challanNo, 64),
      challanDate: clampStr(input.challanDate, 32),
      retestDate: clampStr(input.retestDate, 32),
      retestPeriodDays: Math.max(0, Number(input.retestPeriodDays) || 365),
      poRate: Math.max(0, Number(input.poRate) || 0),
      quarantineQty: Math.max(0, Number(input.quarantineQty) || 0),
      undertestQty: Math.max(0, Number(input.undertestQty) || 0),
      approvedQty: Math.max(0, Number(input.approvedQty) || 0),
      holdQty: Math.max(0, Number(input.holdQty) || 0),
      rejectedQty: Math.max(0, Number(input.rejectedQty) || 0),
      minStock: Math.max(0, Number(input.minStock) || 0),
      reorderLevel: Math.max(0, Number(input.reorderLevel) || 0),
      reserveQty: Math.max(0, Number(input.reserveQty) || 0),
      alternateCode: clampStr(input.alternateCode, 32),
    };
    const whCode = warehouseLookup.get(input.warehouseId)?.code ?? input.warehouseId;
    if (requiresDataApproval) {
      await enqueueApprovalRequest({
        category: 'OperationalData',
        operation: 'Add',
        targetCollection: 'materials',
        targetDocId: id,
        targetLabel: `${cleanPayload.itemCode} · ${cleanPayload.controlNo}`,
        area: 'RM Inventory',
        location: whCode,
        reason: 'Requested new raw material lot receipt',
        changes: [
          { field: 'quarantineQty', before: '0', after: String(cleanPayload.quarantineQty) },
          { field: 'approvedQty', before: '0', after: String(cleanPayload.approvedQty) },
        ],
        payload: cleanPayload,
        auditModule: 'RM Inventory',
      });
      return;
    }
    try {
      await setDoc(doc(db, 'materials', id), {
        ownerId: user.uid,
        workspaceId: workspace.id,
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditEntry({
        area: 'RM Inventory',
        location: whCode,
        module: 'RM Inventory',
        actionType: 'Create',
        entityType: 'MaterialLot',
        entityId: id,
        entityLabel: `${input.itemCode} · ${input.controlNo}`,
        reason: 'Received new raw material lot',
        changes: [
          { field: 'quarantineQty', before: '0', after: String(input.quarantineQty) },
          { field: 'approvedQty', before: '0', after: String(input.approvedQty) },
        ],
      });
      showToast(`Lot ${input.controlNo} (${input.itemCode}) saved to inventory.`, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `materials/${id}`);
    }
  };

  const importFromCatalog = async (item: ReferenceCatalogItem, warehouseId: string) => {
    const controlNo = `1226${Math.floor(10000 + Math.random() * 89999)}`;
    await addMaterialLot({
      itemCode: item.itemCode,
      controlNo,
      barcode: `${item.itemCode}-${controlNo}`,
      name: item.name,
      uom: item.uom,
      groupName: item.groupName,
      subGroup: item.subGroup,
      manufacturer: item.manufacturer,
      vendorCode: item.manufacturer.split(' ')[0] || 'VEND',
      vendorName: item.manufacturer,
      warehouseId,
      challanNo: `CH-${Math.floor(1000 + Math.random() * 8999)}`,
      challanDate: new Date().toISOString().slice(0, 10),
      retestDate: new Date(Date.now() + 300 * 86400000).toISOString().slice(0, 10),
      retestPeriodDays: 365,
      poRate: item.defaultRate,
      quarantineQty: 15,
      undertestQty: 0,
      approvedQty: 25,
      holdQty: 0,
      rejectedQty: 0,
      minStock: 10,
      reorderLevel: 20,
      reserveQty: 0,
      alternateCode: item.alternateCode,
    });
  };

  const updateMaterialQc = async (
    lotId: string,
    patch: Partial<
      Pick<
        MaterialLotDoc,
        | 'quarantineQty'
        | 'undertestQty'
        | 'approvedQty'
        | 'holdQty'
        | 'rejectedQty'
        | 'reserveQty'
        | 'warehouseId'
      >
    >,
    reason = 'QC / Floor stock transaction'
  ) => {
    if (!permissions.canApproveQc && !permissions.canReceiveStock && !permissions.canRectifyData) {
      showToast('Current role lacks permission to update lot quantities.', 'error');
      return;
    }
    const existing = allMaterials.find((l) => l.id === lotId);
    if (!existing) return;

    const diffs: AuditChangeDiff[] = [];
    (Object.keys(patch) as Array<keyof typeof patch>).forEach((k) => {
      const nextVal = patch[k];
      if (nextVal !== undefined && String(existing[k] ?? '') !== String(nextVal)) {
        diffs.push({
          field: String(k),
          before: String(existing[k] ?? ''),
          after: String(nextVal),
        });
      }
    });

    const isRegisterLot = lotId.startsWith('reg_') || registerLots.some((l) => l.id === lotId);
    if (requiresDataApproval) {
      await enqueueApprovalRequest({
        category: 'OperationalData',
        operation: 'Modify',
        targetCollection: isRegisterLot ? 'rmRegisters' : 'materials',
        targetDocId: lotId,
        targetLabel: `${existing.itemCode} · ${existing.controlNo}`,
        area: 'RM Inventory',
        location: warehouseLookup.get(existing.warehouseId)?.code ?? existing.warehouseId,
        reason,
        changes: diffs,
        payload: stripUndefinedDeep(patch as Record<string, unknown>),
        auditModule: 'RM Inventory',
      });
      return;
    }

    if (isRegisterLot && user) {
      const regId = `reg_${user.uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
      const nextLots = registerLots.map((l) => (l.id === lotId ? { ...l, ...patch } : l));
      try {
        await updateDoc(doc(db, 'rmRegisters', regId), {
          lots: nextLots,
          updatedAt: serverTimestamp(),
        });
        await writeAuditEntry({
          area: 'RM Inventory',
          location: warehouseLookup.get(existing.warehouseId)?.code ?? existing.warehouseId,
          module: 'RM Inventory',
          actionType: 'QcRelease',
          entityType: 'MaterialLot',
          entityId: lotId,
          entityLabel: `${existing.itemCode} · ${existing.controlNo}`,
          reason,
          changes: diffs,
        });
        showToast('Register lot quantities / location updated.', 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `rmRegisters/${regId}`);
      }
      return;
    }

    try {
      await updateDoc(doc(db, 'materials', lotId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      await writeAuditEntry({
        area: 'RM Inventory',
        location: warehouseLookup.get(existing.warehouseId)?.code ?? existing.warehouseId,
        module: 'RM Inventory',
        actionType: 'QcRelease',
        entityType: 'MaterialLot',
        entityId: lotId,
        entityLabel: `${existing.itemCode} · ${existing.controlNo}`,
        reason,
        changes: diffs,
      });
      showToast('Lot quantities / location updated.', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `materials/${lotId}`);
    }
  };

  const rectifyMaterialLot = async (
    lotId: string,
    patch: Partial<Omit<MaterialLotDoc, 'id' | 'ownerId' | 'workspaceId'>>,
    reason: string
  ): Promise<boolean> => {
    if (!permissions.canRectifyData) {
      showToast('Current role does not have Data Rectification rights.', 'error');
      return false;
    }
    if (!reason.trim()) {
      showToast('A mandatory Audit Reason is required for data rectification.', 'error');
      return false;
    }
    const existing = allMaterials.find((l) => l.id === lotId);
    if (!existing) return false;

    const cleanPatch: Record<string, unknown> = { ...patch };
    const diffs: AuditChangeDiff[] = [];
    (Object.keys(cleanPatch) as Array<keyof MaterialLotDoc>).forEach((key) => {
      const nextVal = cleanPatch[key];
      const prevVal = existing[key];
      if (nextVal !== undefined && String(prevVal ?? '') !== String(nextVal ?? '')) {
        diffs.push({
          field: String(key),
          before: String(prevVal ?? '—'),
          after: String(nextVal ?? '—'),
        });
      }
    });

    if (diffs.length === 0) {
      showToast('No field values changed.', 'info');
      return false;
    }

    const updatedLot: MaterialLotDoc = {
      ...existing,
      ...patch,
      materialValue:
        patch.poRate !== undefined ||
        patch.quarantineQty !== undefined ||
        patch.undertestQty !== undefined ||
        patch.approvedQty !== undefined
          ? Number(
              (
                ((patch.quarantineQty ?? existing.quarantineQty) +
                  (patch.undertestQty ?? existing.undertestQty) +
                  (patch.approvedQty ?? existing.approvedQty)) *
                (patch.poRate ?? existing.poRate)
              ).toFixed(2)
            )
          : existing.materialValue,
    };

    const isRegisterLot = lotId.startsWith('reg_') || registerLots.some((l) => l.id === lotId);
    if (requiresDataApproval) {
      return enqueueApprovalRequest({
        category: 'OperationalData',
        operation: 'Modify',
        targetCollection: isRegisterLot ? 'rmRegisters' : 'materials',
        targetDocId: lotId,
        targetLabel: `${existing.itemCode} · ${existing.controlNo}`,
        area: 'RM Inventory',
        location: warehouseLookup.get(existing.warehouseId)?.code ?? existing.warehouseId,
        reason,
        changes: diffs,
        payload: stripUndefinedDeep(patch as Record<string, unknown>),
        auditModule: 'RM Inventory',
      });
    }

    try {
      if (isRegisterLot && user) {
        const regId = `reg_${user.uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
        const nextLots = registerLots.map((l) => (l.id === lotId ? updatedLot : l));
        await updateDoc(doc(db, 'rmRegisters', regId), {
          lots: nextLots,
          updatedAt: serverTimestamp(),
        });
      } else {
        const firestorePatch: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        const allowedKeys = [
          'itemCode',
          'controlNo',
          'barcode',
          'name',
          'uom',
          'groupName',
          'subGroup',
          'manufacturer',
          'vendorCode',
          'vendorName',
          'warehouseId',
          'challanNo',
          'challanDate',
          'retestDate',
          'retestPeriodDays',
          'poRate',
          'quarantineQty',
          'undertestQty',
          'approvedQty',
          'holdQty',
          'rejectedQty',
          'minStock',
          'reorderLevel',
          'reserveQty',
          'alternateCode',
        ] as const;
        allowedKeys.forEach((k) => {
          if (patch[k] !== undefined) {
            firestorePatch[k] = patch[k];
          }
        });
        await updateDoc(doc(db, 'materials', lotId), firestorePatch);
      }

      await writeAuditEntry({
        area: `Div ${updatedLot.divisionCode ?? 'F'} · RM Inventory`,
        location: warehouseLookup.get(updatedLot.warehouseId)?.code ?? updatedLot.warehouseId,
        module: 'RM Inventory',
        actionType: 'Rectification',
        entityType: 'MaterialLot',
        entityId: lotId,
        entityLabel: `${updatedLot.itemCode} · ${updatedLot.controlNo}`,
        reason,
        changes: diffs,
      });

      showToast(
        `Rectified ${updatedLot.itemCode} (${diffs.length} field(s)) with Audit Trail.`,
        'success'
      );
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rectifyMaterialLot/${lotId}`);
    }
  };

  const deleteMaterialLot = async (lotId: string, reason = 'Lot removal request') => {
    const existing = allMaterials.find((l) => l.id === lotId);
    const isRegisterLot = lotId.startsWith('reg_') || registerLots.some((l) => l.id === lotId);

    if (!permissions.canDeleteLot) {
      if (activeStaffUser?.role === 'Manager' || activeStaffUser?.role === 'QA_Supervisor') {
        await enqueueApprovalRequest({
          category: 'OperationalData',
          operation: 'Delete',
          targetCollection: isRegisterLot ? 'rmRegisters' : 'materials',
          targetDocId: lotId,
          targetLabel: existing ? `${existing.itemCode} · ${existing.controlNo}` : lotId,
          area: 'RM Inventory',
          location: existing ? (warehouseLookup.get(existing.warehouseId)?.code ?? existing.warehouseId) : 'ALL',
          reason,
          changes: [{ field: 'status', before: 'Active', after: 'Deleted' }],
          payload: { lotId },
          auditModule: 'RM Inventory',
        });
        return;
      }
      showToast('Only Admin can delete inventory lots.', 'error');
      return;
    }
    if (isRegisterLot && user) {
      const regId = `reg_${user.uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
      const nextLots = registerLots.filter((l) => l.id !== lotId);
      try {
        await updateDoc(doc(db, 'rmRegisters', regId), {
          lots: nextLots,
          updatedAt: serverTimestamp(),
        });
        await writeAuditEntry({
          area: 'RM Inventory',
          location: existing ? (warehouseLookup.get(existing.warehouseId)?.code ?? existing.warehouseId) : 'ALL',
          module: 'RM Inventory',
          actionType: 'Delete',
          entityType: 'MaterialLot',
          entityId: lotId,
          entityLabel: existing ? `${existing.itemCode} · ${existing.controlNo}` : lotId,
          reason,
          changes: [{ field: 'status', before: 'Active', after: 'Deleted' }],
        });
        showToast('Register inventory lot removed (audited).', 'info');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `rmRegisters/${regId}`);
      }
      return;
    }

    try {
      await deleteDoc(doc(db, 'materials', lotId));
      await writeAuditEntry({
        area: 'RM Inventory',
        location: existing ? (warehouseLookup.get(existing.warehouseId)?.code ?? existing.warehouseId) : 'ALL',
        module: 'RM Inventory',
        actionType: 'Delete',
        entityType: 'MaterialLot',
        entityId: lotId,
        entityLabel: existing ? `${existing.itemCode} · ${existing.controlNo}` : lotId,
        reason,
        changes: [{ field: 'status', before: 'Active', after: 'Deleted' }],
      });
      showToast('Inventory lot removed (audited).', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `materials/${lotId}`);
    }
  };

  const updateFormula = async (
    formulaId: string,
    patch: Partial<Omit<FormulaDoc, 'id' | 'ownerId' | 'workspaceId'>>
  ) => {
    if (!permissions.canEditMfr) {
      showToast('Current role does not have permission to edit MFR/BOM.', 'error');
      return;
    }
    if (requiresDataApproval) {
      const existing = formulas.find((f) => f.id === formulaId);
      await enqueueApprovalRequest({
        category: 'OperationalData',
        operation: 'Modify',
        targetCollection: 'formulas',
        targetDocId: formulaId,
        targetLabel: existing ? `${existing.productCode} · ${existing.productName}` : formulaId,
        area: 'MFR & BOM',
        location: activeStaffUser?.allowedLocations[0] || 'WH01',
        reason: 'Requested MFR/BOM batch scale or potency adjustment',
        changes: [{ field: 'formulaUpdate', before: 'Current', after: 'Proposed update' }],
        payload: stripUndefinedDeep(patch as Record<string, unknown>),
        auditModule: 'MFR & BOM',
      });
      return;
    }
    try {
      await updateDoc(doc(db, 'formulas', formulaId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `formulas/${formulaId}`);
    }
  };

  const rectifyFormula = async (
    formulaId: string,
    patch: Partial<Omit<FormulaDoc, 'id' | 'ownerId' | 'workspaceId'>>,
    reason: string,
    explicitChanges?: AuditChangeDiff[]
  ): Promise<boolean> => {
    if (!permissions.canEditMfr && !permissions.canRectifyData) {
      showToast('Current role cannot rectify MFR / BOM formulas.', 'error');
      return false;
    }
    if (!reason.trim()) {
      showToast('Audit reason is required to rectify MFR / BOM.', 'error');
      return false;
    }
    const existing = formulas.find((f) => f.id === formulaId);
    if (!existing) return false;

    const diffs: AuditChangeDiff[] = explicitChanges ? [...explicitChanges] : [];
    if (!explicitChanges) {
      if (patch.productName && patch.productName !== existing.productName) {
        diffs.push({ field: 'productName', before: existing.productName, after: patch.productName });
      }
      if (patch.targetBatchSize !== undefined && patch.targetBatchSize !== existing.targetBatchSize) {
        diffs.push({
          field: 'targetBatchSize',
          before: String(existing.targetBatchSize),
          after: String(patch.targetBatchSize),
        });
      }
      if (patch.excessMarginPct !== undefined && patch.excessMarginPct !== existing.excessMarginPct) {
        diffs.push({
          field: 'excessMarginPct',
          before: String(existing.excessMarginPct),
          after: String(patch.excessMarginPct),
        });
      }
      if (patch.apiSlots) {
        patch.apiSlots.forEach((slot, idx) => {
          const prev = existing.apiSlots[idx];
          if (prev && prev.coaAssayPct !== slot.coaAssayPct) {
            diffs.push({
              field: `${slot.apiRmCode}.coaAssayPct`,
              before: `${prev.coaAssayPct}%`,
              after: `${slot.coaAssayPct}%`,
            });
          }
          if (prev && prev.coaLodPct !== slot.coaLodPct) {
            diffs.push({
              field: `${slot.apiRmCode}.coaLodPct`,
              before: `${prev.coaLodPct}%`,
              after: `${slot.coaLodPct}%`,
            });
          }
        });
      }
    }

    if (requiresDataApproval) {
      return enqueueApprovalRequest({
        category: 'OperationalData',
        operation: 'Modify',
        targetCollection: 'formulas',
        targetDocId: formulaId,
        targetLabel: `${existing.productCode} · ${patch.productName ?? existing.productName}`,
        area: 'MFR & BOM',
        location: activeStaffUser?.allowedLocations[0] || 'WH01',
        reason,
        changes: diffs.length > 0 ? diffs : [{ field: 'bomItems', before: 'Previous BOM', after: 'Updated BOM' }],
        payload: stripUndefinedDeep(patch as Record<string, unknown>),
        auditModule: 'MFR & BOM',
      });
    }

    try {
      await updateDoc(doc(db, 'formulas', formulaId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      await writeAuditEntry({
        area: 'MFR & BOM',
        location: activeStaffUser?.allowedLocations[0] || 'WH01',
        module: 'MFR & BOM',
        actionType: 'Rectification',
        entityType: 'FormulaRecord',
        entityId: formulaId,
        entityLabel: `${existing.productCode} · ${patch.productName ?? existing.productName}`,
        reason,
        changes: diffs.length > 0 ? diffs : [{ field: 'bomItems', before: 'Previous BOM', after: 'Updated BOM' }],
      });
      showToast(`Rectified ${existing.productCode} with Audit Trail.`, 'success');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `formulas/${formulaId}`);
    }
  };

  const createFormula = async (input: Omit<FormulaDoc, 'id' | 'ownerId' | 'workspaceId'>) => {
    if (!user || !workspace) return;
    if (!permissions.canEditMfr) {
      showToast('Current role cannot create MFR formulas.', 'error');
      return;
    }
    const id = makeId('mfr');
    const cleanPayload = {
      productCode: clampStr(input.productCode, 48),
      productName: clampStr(input.productName, 200),
      standardBatchSize: Math.max(1, Number(input.standardBatchSize) || 1000000),
      targetBatchSize: Math.max(1, Number(input.targetBatchSize) || 1000000),
      excessMarginPct: Math.max(0, Math.min(100, Number(input.excessMarginPct) || 5)),
      apiSlots: input.apiSlots.slice(0, 5),
      bomItems: input.bomItems.slice(0, 30),
    };
    if (requiresDataApproval) {
      await enqueueApprovalRequest({
        category: 'OperationalData',
        operation: 'Add',
        targetCollection: 'formulas',
        targetDocId: id,
        targetLabel: `${cleanPayload.productCode} · ${cleanPayload.productName}`,
        area: 'MFR & BOM',
        location: activeStaffUser?.allowedLocations[0] || 'WH01',
        reason: 'Requested new Master Formula Record creation',
        changes: [{ field: 'targetBatchSize', before: '—', after: String(cleanPayload.targetBatchSize) }],
        payload: stripUndefinedDeep(cleanPayload),
        auditModule: 'MFR & BOM',
      });
      return;
    }
    try {
      await setDoc(doc(db, 'formulas', id), {
        ownerId: user.uid,
        workspaceId: workspace.id,
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditEntry({
        area: 'MFR & BOM',
        location: 'WH01',
        module: 'MFR & BOM',
        actionType: 'Create',
        entityType: 'FormulaRecord',
        entityId: id,
        entityLabel: `${input.productCode} · ${input.productName}`,
        reason: 'Created new Master Formula Record',
        changes: [{ field: 'targetBatchSize', before: '—', after: String(input.targetBatchSize) }],
      });
      showToast(`MFR Formula ${input.productName} created.`, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `formulas/${id}`);
    }
  };

  const createPurchaseOrder = async (input: {
    supplierId: string;
    supplierName: string;
    warehouseId: string;
    items: PurchaseOrderLine[];
  }) => {
    if (!user || !workspace) return;
    if (!permissions.canCreatePo) {
      showToast('Current role cannot create purchase orders.', 'error');
      return;
    }
    const id = makeId('po');
    const totalAmount = input.items.reduce((s, item) => s + item.lineTotal, 0);
    const poNumber = `PO-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 899)}`;
    const cleanPayload = {
      poNumber,
      supplierId: input.supplierId,
      supplierName: clampStr(input.supplierName, 160),
      warehouseId: input.warehouseId,
      status: 'Draft' as PurchaseOrderStatus,
      totalAmount: Number(totalAmount.toFixed(2)),
      syncedToQuickBooks: false,
      items: input.items.slice(0, 25),
    };
    const whLoc = warehouseLookup.get(input.warehouseId)?.code ?? input.warehouseId;
    if (requiresDataApproval) {
      await enqueueApprovalRequest({
        category: 'OperationalData',
        operation: 'Add',
        targetCollection: 'purchaseOrders',
        targetDocId: id,
        targetLabel: `${poNumber} · ${cleanPayload.supplierName}`,
        area: 'Warehouses & POs',
        location: whLoc,
        reason: 'Requested new Purchase Order creation from shortages',
        changes: [{ field: 'totalAmount', before: '0', after: String(cleanPayload.totalAmount) }],
        payload: stripUndefinedDeep(cleanPayload),
        auditModule: 'Warehouses & POs',
      });
      return;
    }

    try {
      await setDoc(doc(db, 'purchaseOrders', id), {
        ownerId: user.uid,
        workspaceId: workspace.id,
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logActivity('Automation', `Created ${poNumber}`, `Draft PO for ${input.supplierName} (${input.items.length} line items).`);
      await writeAuditEntry({
        area: 'Warehouses & POs',
        location: whLoc,
        module: 'Warehouses & POs',
        actionType: 'Create',
        entityType: 'PurchaseOrder',
        entityId: id,
        entityLabel: `${poNumber} · ${input.supplierName}`,
        reason: 'Generated PO from MRP shortages',
        changes: [{ field: 'totalAmount', before: '0', after: String(totalAmount.toFixed(2)) }],
      });
      showToast(`Purchase Order ${poNumber} created.`, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `purchaseOrders/${id}`);
    }
  };

  const advancePurchaseOrderStatus = async (
    po: PurchaseOrderDoc,
    nextStatus: PurchaseOrderStatus
  ) => {
    if (!permissions.canReceiveStock && !permissions.canCreatePo) {
      showToast('Current role cannot advance purchase orders.', 'error');
      return;
    }
    if (requiresDataApproval) {
      await enqueueApprovalRequest({
        category: 'OperationalData',
        operation: 'Modify',
        targetCollection: 'purchaseOrders',
        targetDocId: po.id,
        targetLabel: `${po.poNumber} · ${po.supplierName}`,
        area: 'Warehouses & POs',
        location: warehouseLookup.get(po.warehouseId)?.code ?? po.warehouseId,
        reason: `Requested advancing PO status from ${po.status} to ${nextStatus}`,
        changes: [{ field: 'status', before: po.status, after: nextStatus }],
        payload: { status: nextStatus },
        auditModule: 'Warehouses & POs',
      });
      return;
    }
    try {
      await updateDoc(doc(db, 'purchaseOrders', po.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      if (nextStatus === 'Quarantine Received' && user) {
        const updatedRegisterLots = [...registerLots];
        let registerModified = false;

        for (const line of po.items) {
          const regIdx = updatedRegisterLots.findIndex((m) => m.itemCode === line.itemCode);
          if (regIdx >= 0) {
            const target = updatedRegisterLots[regIdx];
            updatedRegisterLots[regIdx] = {
              ...target,
              quarantineQty: Number((target.quarantineQty + line.qty).toFixed(3)),
            };
            registerModified = true;
            continue;
          }

          const existingLot = docMaterials.find(
            (m) => m.itemCode === line.itemCode && m.warehouseId === po.warehouseId
          );
          if (existingLot) {
            await updateDoc(doc(db, 'materials', existingLot.id), {
              quarantineQty: Number((existingLot.quarantineQty + line.qty).toFixed(3)),
              updatedAt: serverTimestamp(),
            });
          } else {
            await addMaterialLot({
              itemCode: line.itemCode,
              controlNo: `CN-${Math.floor(100000 + Math.random() * 899999)}`,
              barcode: `${line.itemCode}-${po.poNumber}`,
              name: line.description,
              uom: line.uom,
              groupName: 'RAW MATERIAL(S)',
              subGroup: line.itemCode.startsWith('A') ? 'API' : 'Excipient',
              manufacturer: po.supplierName,
              vendorCode: po.supplierId.slice(0, 12),
              vendorName: po.supplierName,
              warehouseId: po.warehouseId,
              challanNo: po.poNumber,
              challanDate: new Date().toISOString().slice(0, 10),
              retestDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
              retestPeriodDays: 365,
              poRate: line.unitRate,
              quarantineQty: line.qty,
              undertestQty: 0,
              approvedQty: 0,
              holdQty: 0,
              rejectedQty: 0,
              minStock: 10,
              reorderLevel: 25,
              reserveQty: 0,
              alternateCode: '',
            });
          }
        }

        if (registerModified) {
          const regId = `reg_${user.uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
          await updateDoc(doc(db, 'rmRegisters', regId), {
            lots: updatedRegisterLots,
            updatedAt: serverTimestamp(),
          });
        }
      }

      await writeAuditEntry({
        area: 'Warehouses & POs',
        location: warehouseLookup.get(po.warehouseId)?.code ?? po.warehouseId,
        module: 'Warehouses & POs',
        actionType: 'QcRelease',
        entityType: 'PurchaseOrder',
        entityId: po.id,
        entityLabel: `${po.poNumber} · ${po.supplierName}`,
        reason: `Advanced PO status to ${nextStatus}`,
        changes: [{ field: 'status', before: po.status, after: nextStatus }],
      });

      showToast(`PO ${po.poNumber} moved to ${nextStatus}.`, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `purchaseOrders/${po.id}`);
    }
  };

  const syncShopify = async () => {
    if (!workspace) return;
    if (!permissions.canSyncIntegrations) {
      showToast('Current role lacks integration sync permission.', 'error');
      return;
    }
    try {
      const resp = await fetch('/api/integrations/shopify/sync', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          storeUrl: workspace.shopifyStoreUrl,
          items: materials.map((m) => ({
            itemCode: m.itemCode,
            name: m.name,
            approvedQty: m.approvedQty,
            reserveQty: m.reserveQty,
            uom: m.uom,
          })),
        }),
      });
      const data = await parseApiResponse<{ syncedAt?: string; summary?: string }>(resp);
      if (!resp.ok || !data.ok) throw new Error(data.error || 'Shopify sync failed');

      await updateDoc(doc(db, 'workspaces', workspace.id), {
        lastSyncAt: data.syncedAt,
        updatedAt: serverTimestamp(),
      });
      await logActivity('Shopify', 'Storefront SKU Sync', data.summary || 'Synced', 'Success');
      showToast(data.summary || 'Shopify sync completed.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Shopify sync error', 'error');
    }
  };

  const syncQuickBooks = async () => {
    if (!workspace) return;
    if (!permissions.canSyncIntegrations) {
      showToast('Current role lacks integration sync permission.', 'error');
      return;
    }
    try {
      const totalInventoryValue = materials.reduce(
        (sum, m) => sum + (m.approvedQty + m.quarantineQty + m.undertestQty) * m.poRate,
        0
      );
      const pendingPos = scopedPurchaseOrders.filter(
        (p) => !p.syncedToQuickBooks && p.status !== 'Completed'
      );

      const resp = await fetch('/api/integrations/quickbooks/sync', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          companyName: workspace.quickbooksCompany,
          purchaseOrders: pendingPos.map((p) => ({
            poNumber: p.poNumber,
            supplierName: p.supplierName,
            totalAmount: p.totalAmount,
            status: p.status,
          })),
          totalInventoryValue,
        }),
      });
      const data = await parseApiResponse<{ syncedAt?: string; journalRef?: string; summary?: string }>(resp);
      if (!resp.ok || !data.ok) throw new Error(data.error || 'QuickBooks sync failed');

      for (const po of pendingPos) {
        await updateDoc(doc(db, 'purchaseOrders', po.id), {
          syncedToQuickBooks: true,
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(doc(db, 'workspaces', workspace.id), {
        lastSyncAt: data.syncedAt,
        updatedAt: serverTimestamp(),
      });
      await logActivity('QuickBooks', `Journal ${data.journalRef || ''}`, data.summary || 'Synced', 'Success');
      showToast(data.summary || 'QuickBooks sync completed.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'QuickBooks sync error', 'error');
    }
  };

  const sendUrgentReorderEmail = async (
    recipient: string,
    shortages: Array<{ itemCode: string; name: string; netPurchaseQty: number; uom: string }>,
    expiringLots: Array<{ itemCode: string; controlNo: string; retestDate: string }>
  ) => {
    if (!workspace) return null;
    try {
      const resp = await fetch('/api/alerts/email', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          recipient,
          workspaceName: headerConfig?.appTitle || workspace.name,
          shortages,
          expiringLots,
        }),
      });
      const data = await parseApiResponse<{ subject?: string; mailtoUrl?: string; previewText?: string }>(resp);
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Failed to dispatch alert email');
      }
      await logActivity(
        'EmailAlert',
        `Dispatched to ${recipient}`,
        data.subject || 'Urgent reorder alert',
        shortages.length > 0 ? 'Warning' : 'Success'
      );
      showToast(`Urgent reorder alert sent for ${recipient}.`, 'success');
      return { mailtoUrl: data.mailtoUrl as string, previewText: data.previewText as string };
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Email alert error', 'error');
      return null;
    }
  };

  const addAllowedUser = async (
    input: Omit<AllowedUserDoc, 'id' | 'ownerId' | 'workspaceId'>,
    reason: string,
    options?: { queueForReview?: boolean }
  ): Promise<boolean> => {
    if (!user || !workspace || !activeStaffUser) return false;
    if (!permissions.canProposeUserChanges) {
      showToast('Current role cannot add or request authorized staff users.', 'error');
      return false;
    }
    const trimmedReason = clampStr(reason, 400) || 'Authorized new staff profile';
    const id = makeId('usr');
    const cleanOrgId = clampStr(input.organizationId || organizationId || 'ORG-PH-183', 48) || 'ORG-PH-183';
    const cleanOrgList =
      input.allowedOrganizations && input.allowedOrganizations.length > 0
        ? input.allowedOrganizations.slice(0, 15)
        : [cleanOrgId];
    const cleanUserPayload = {
      employeeId: clampStr(input.employeeId, 32),
      displayName: clampStr(input.displayName, 120),
      email: clampStr(input.email, 200),
      role: input.role,
      organizationId: cleanOrgId,
      allowedOrganizations: cleanOrgList,
      allowedAreas: input.allowedAreas.slice(0, 15),
      allowedLocations: input.allowedLocations.slice(0, 15),
      allowedGroups: input.allowedGroups.slice(0, 15),
      canModifyHeaders: Boolean(input.canModifyHeaders),
      canRectifyData: Boolean(input.canRectifyData),
      status: input.status,
    };
    const diffs: AuditChangeDiff[] = [
      { field: 'role', before: 'None', after: cleanUserPayload.role },
      { field: 'organizationId', before: 'None', after: cleanOrgId },
      { field: 'allowedLocations', before: 'None', after: cleanUserPayload.allowedLocations.join(', ') },
      { field: 'allowedAreas', before: 'None', after: cleanUserPayload.allowedAreas.join(', ') },
    ];

    if (activeStaffUser.role !== 'Admin' || options?.queueForReview) {
      return enqueueApprovalRequest({
        category: 'UserGovernance',
        operation: 'Add',
        targetCollection: 'allowedUsers',
        targetDocId: id,
        targetLabel: `${cleanUserPayload.employeeId} · ${cleanUserPayload.displayName} (${cleanUserPayload.role})`,
        organizationId: cleanOrgId,
        area: 'Access Control',
        location: cleanUserPayload.allowedLocations.join(', ') || 'ALL',
        reason: trimmedReason,
        changes: diffs,
        payload: cleanUserPayload,
        auditModule: 'Access Control',
      });
    }

    try {
      await setDoc(doc(db, 'allowedUsers', id), {
        ownerId: user.uid,
        workspaceId: workspace.id,
        ...cleanUserPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await recordAdminApprovalEntry({
        category: 'UserGovernance',
        operation: 'Add',
        targetCollection: 'allowedUsers',
        targetDocId: id,
        targetLabel: `${cleanUserPayload.employeeId} · ${cleanUserPayload.displayName} (${cleanUserPayload.role})`,
        organizationId: cleanOrgId,
        area: 'Access Control',
        location: cleanUserPayload.allowedLocations.join(', ') || 'ALL',
        reason: trimmedReason,
        changes: diffs,
        payload: cleanUserPayload,
        reviewNote: 'Direct Admin authorization & mandatory sign-off',
      });
      await writeAuditEntry({
        area: 'Access Control',
        location: cleanUserPayload.allowedLocations.join(', ') || 'ALL',
        module: 'Access Control',
        actionType: 'AccessChange',
        entityType: 'AllowedUser',
        entityId: id,
        entityLabel: `${cleanUserPayload.employeeId} · ${cleanUserPayload.displayName} (${cleanUserPayload.role})`,
        reason: trimmedReason,
        changes: diffs,
      });
      showToast(`Authorized ${cleanUserPayload.employeeId} (${cleanUserPayload.role}) with Admin Sign-Off.`, 'success');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `allowedUsers/${id}`);
    }
  };

  const updateAllowedUser = async (
    accessId: string,
    patch: Partial<Omit<AllowedUserDoc, 'id' | 'ownerId' | 'workspaceId'>>,
    reason: string,
    options?: { queueForReview?: boolean }
  ): Promise<boolean> => {
    if (!activeStaffUser) return false;
    if (!permissions.canProposeUserChanges) {
      showToast('Current role cannot modify or request user access updates.', 'error');
      return false;
    }
    const existing = allowedUsers.find((u) => u.id === accessId);
    if (!existing) return false;

    const diffs: AuditChangeDiff[] = [];
    if (patch.displayName && patch.displayName !== existing.displayName) {
      diffs.push({ field: 'displayName', before: existing.displayName, after: patch.displayName });
    }
    if (patch.role && patch.role !== existing.role) {
      diffs.push({ field: 'role', before: existing.role, after: patch.role });
    }
    if (patch.organizationId && patch.organizationId !== (existing.organizationId || 'ALL')) {
      diffs.push({
        field: 'organizationId',
        before: existing.organizationId || 'ALL',
        after: patch.organizationId,
      });
    }
    if (patch.status && patch.status !== existing.status) {
      diffs.push({ field: 'status', before: existing.status, after: patch.status });
    }
    if (patch.allowedAreas && patch.allowedAreas.join(',') !== existing.allowedAreas.join(',')) {
      diffs.push({
        field: 'allowedAreas',
        before: existing.allowedAreas.join(', '),
        after: patch.allowedAreas.join(', '),
      });
    }
    if (
      patch.allowedLocations &&
      patch.allowedLocations.join(',') !== existing.allowedLocations.join(',')
    ) {
      diffs.push({
        field: 'allowedLocations',
        before: existing.allowedLocations.join(', '),
        after: patch.allowedLocations.join(', '),
      });
    }
    if (patch.allowedGroups && patch.allowedGroups.join(',') !== existing.allowedGroups.join(',')) {
      diffs.push({
        field: 'allowedGroups',
        before: existing.allowedGroups.join(', '),
        after: patch.allowedGroups.join(', '),
      });
    }
    if (
      patch.canModifyHeaders !== undefined &&
      patch.canModifyHeaders !== existing.canModifyHeaders
    ) {
      diffs.push({
        field: 'canModifyHeaders',
        before: String(existing.canModifyHeaders),
        after: String(patch.canModifyHeaders),
      });
    }
    if (patch.canRectifyData !== undefined && patch.canRectifyData !== existing.canRectifyData) {
      diffs.push({
        field: 'canRectifyData',
        before: String(existing.canRectifyData),
        after: String(patch.canRectifyData),
      });
    }

    const finalDiffs =
      diffs.length > 0 ? diffs : [{ field: 'profile', before: 'Previous', after: 'Updated' }];
    const cleanPatch = stripUndefinedDeep(patch as Record<string, unknown>);
    const targetOrg =
      patch.organizationId || existing.organizationId || organizationId || 'ORG-PH-183';
    const targetLoc =
      (patch.allowedLocations ?? existing.allowedLocations).join(', ') || 'ALL';
    const trimmedReason = clampStr(reason, 400) || 'Updated user access scope';

    if (activeStaffUser.role !== 'Admin' || options?.queueForReview) {
      return enqueueApprovalRequest({
        category: 'UserGovernance',
        operation: 'Modify',
        targetCollection: 'allowedUsers',
        targetDocId: accessId,
        targetLabel: `${existing.employeeId} · ${patch.displayName ?? existing.displayName}`,
        organizationId: targetOrg,
        area: 'Access Control',
        location: targetLoc,
        reason: trimmedReason,
        changes: finalDiffs,
        payload: cleanPatch,
        auditModule: 'Access Control',
      });
    }

    try {
      await updateDoc(doc(db, 'allowedUsers', accessId), {
        ...cleanPatch,
        updatedAt: serverTimestamp(),
      });
      await recordAdminApprovalEntry({
        category: 'UserGovernance',
        operation: 'Modify',
        targetCollection: 'allowedUsers',
        targetDocId: accessId,
        targetLabel: `${existing.employeeId} · ${patch.displayName ?? existing.displayName}`,
        organizationId: targetOrg,
        area: 'Access Control',
        location: targetLoc,
        reason: trimmedReason,
        changes: finalDiffs,
        payload: cleanPatch,
        reviewNote: 'Direct Admin modification & mandatory sign-off',
      });
      await writeAuditEntry({
        area: 'Access Control',
        location: targetLoc,
        module: 'Access Control',
        actionType: 'AccessChange',
        entityType: 'AllowedUser',
        entityId: accessId,
        entityLabel: `${existing.employeeId} · ${patch.displayName ?? existing.displayName}`,
        reason: trimmedReason,
        changes: finalDiffs,
      });
      showToast(`Updated permissions for ${existing.employeeId} with Admin Sign-Off.`, 'success');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `allowedUsers/${accessId}`);
    }
  };

  const removeAllowedUser = async (
    accessId: string,
    reason: string,
    options?: { queueForReview?: boolean }
  ): Promise<boolean> => {
    if (!activeStaffUser) return false;
    if (!permissions.canProposeUserChanges) {
      showToast('Current role cannot remove or request user deletion.', 'error');
      return false;
    }
    const existing = allowedUsers.find((u) => u.id === accessId);
    if (!existing) return false;
    if (
      existing.role === 'Admin' &&
      allowedUsers.filter((u) => u.role === 'Admin' && u.status === 'Active').length <= 1
    ) {
      showToast('At least one active Admin account must remain.', 'error');
      return false;
    }
    if (existing.role === 'Admin' && activeStaffUser.role !== 'Admin') {
      showToast('Only an Admin can propose or revoke an Admin account.', 'error');
      return false;
    }

    const trimmedReason = clampStr(reason, 400) || 'Revoked user authorization';
    const targetOrg = existing.organizationId || organizationId || 'ORG-PH-183';
    const targetLoc = existing.allowedLocations.join(', ') || 'ALL';
    const diffs: AuditChangeDiff[] = [
      { field: 'status', before: existing.status, after: 'Revoked / Deleted' },
      { field: 'role', before: existing.role, after: 'Removed' },
    ];

    if (activeStaffUser.role !== 'Admin' || options?.queueForReview) {
      return enqueueApprovalRequest({
        category: 'UserGovernance',
        operation: 'Delete',
        targetCollection: 'allowedUsers',
        targetDocId: accessId,
        targetLabel: `${existing.employeeId} · ${existing.displayName} (${existing.role})`,
        organizationId: targetOrg,
        area: 'Access Control',
        location: targetLoc,
        reason: trimmedReason,
        changes: diffs,
        payload: {
          employeeId: existing.employeeId,
          displayName: existing.displayName,
          role: existing.role,
        },
        auditModule: 'Access Control',
      });
    }

    try {
      await deleteDoc(doc(db, 'allowedUsers', accessId));
      await recordAdminApprovalEntry({
        category: 'UserGovernance',
        operation: 'Delete',
        targetCollection: 'allowedUsers',
        targetDocId: accessId,
        targetLabel: `${existing.employeeId} · ${existing.displayName} (${existing.role})`,
        organizationId: targetOrg,
        area: 'Access Control',
        location: targetLoc,
        reason: trimmedReason,
        changes: diffs,
        payload: { employeeId: existing.employeeId, displayName: existing.displayName },
        reviewNote: 'Direct Admin revocation & mandatory sign-off',
      });
      await writeAuditEntry({
        area: 'Access Control',
        location: targetLoc,
        module: 'Access Control',
        actionType: 'Delete',
        entityType: 'AllowedUser',
        entityId: accessId,
        entityLabel: `${existing.employeeId} · ${existing.displayName}`,
        reason: trimmedReason,
        changes: [{ field: 'status', before: existing.status, after: 'Revoked' }],
      });
      showToast(`Removed authorization for ${existing.employeeId} with Admin Sign-Off.`, 'info');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `allowedUsers/${accessId}`);
    }
  };

  const createWorkerPool = async (
    input: Omit<WorkerPoolDoc, 'id' | 'ownerId' | 'workspaceId'>,
    reason = 'Created operational worker pool'
  ): Promise<boolean> => {
    if (!user || !workspace || !activeStaffUser) return false;
    if (!permissions.canManageWorkerPools) {
      showToast('Current role cannot create worker pools.', 'error');
      return false;
    }
    const id = makeId('pool');
    const cleanPayload = {
      poolCode: clampStr(input.poolCode, 32),
      name: clampStr(input.name, 120),
      department: clampStr(input.department, 80) || 'Operations',
      shift: clampStr(input.shift, 64) || 'General Shift',
      organizationId: clampStr(input.organizationId || organizationId, 48) || organizationId,
      assignedAreas: input.assignedAreas.slice(0, 15),
      assignedLocations: input.assignedLocations.slice(0, 15),
      supervisorEmployeeId: clampStr(input.supervisorEmployeeId, 32),
      memberEmployeeIds: input.memberEmployeeIds.slice(0, 30),
      dailyTaskTarget: Math.max(0, Math.min(10000, Number(input.dailyTaskTarget) || 15)),
      status: input.status === 'Paused' ? 'Paused' : 'Active',
      notes: clampStr(input.notes, 300),
    };
    const diffs: AuditChangeDiff[] = [
      { field: 'poolCode', before: '—', after: cleanPayload.poolCode },
      { field: 'members', before: '0', after: cleanPayload.memberEmployeeIds.join(', ') || 'None' },
      { field: 'dailyTaskTarget', before: '0', after: String(cleanPayload.dailyTaskTarget) },
    ];

    if (activeStaffUser.role !== 'Admin') {
      return enqueueApprovalRequest({
        category: 'WorkerPool',
        operation: 'Add',
        targetCollection: 'workerPools',
        targetDocId: id,
        targetLabel: `${cleanPayload.poolCode} · ${cleanPayload.name}`,
        organizationId: cleanPayload.organizationId,
        area: 'Worker Pools',
        location: cleanPayload.assignedLocations.join(', ') || 'ALL',
        reason,
        changes: diffs,
        payload: cleanPayload,
        auditModule: 'Worker Pools',
      });
    }

    try {
      await setDoc(doc(db, 'workerPools', id), {
        ownerId: user.uid,
        workspaceId: workspace.id,
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await recordAdminApprovalEntry({
        category: 'WorkerPool',
        operation: 'Add',
        targetCollection: 'workerPools',
        targetDocId: id,
        targetLabel: `${cleanPayload.poolCode} · ${cleanPayload.name}`,
        organizationId: cleanPayload.organizationId,
        area: 'Worker Pools',
        location: cleanPayload.assignedLocations.join(', ') || 'ALL',
        reason,
        changes: diffs,
        payload: cleanPayload,
        reviewNote: 'Admin created worker pool',
      });
      await writeAuditEntry({
        area: 'Worker Pools',
        location: cleanPayload.assignedLocations.join(', ') || 'ALL',
        module: 'Worker Pools',
        actionType: 'Create',
        entityType: 'WorkerPool',
        entityId: id,
        entityLabel: `${cleanPayload.poolCode} · ${cleanPayload.name}`,
        reason,
        changes: diffs,
      });
      showToast(`Worker Pool ${cleanPayload.poolCode} created.`, 'success');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `workerPools/${id}`);
    }
  };

  const updateWorkerPool = async (
    poolId: string,
    patch: Partial<Omit<WorkerPoolDoc, 'id' | 'ownerId' | 'workspaceId'>>,
    reason: string
  ): Promise<boolean> => {
    if (!activeStaffUser) return false;
    if (!permissions.canManageWorkerPools) {
      showToast('Current role cannot update worker pools.', 'error');
      return false;
    }
    const existing = allWorkerPools.find((p) => p.id === poolId);
    if (!existing) return false;

    const diffs: AuditChangeDiff[] = [];
    if (patch.name && patch.name !== existing.name) {
      diffs.push({ field: 'name', before: existing.name, after: patch.name });
    }
    if (patch.shift && patch.shift !== existing.shift) {
      diffs.push({ field: 'shift', before: existing.shift, after: patch.shift });
    }
    if (patch.status && patch.status !== existing.status) {
      diffs.push({ field: 'status', before: existing.status, after: patch.status });
    }
    if (patch.dailyTaskTarget !== undefined && patch.dailyTaskTarget !== existing.dailyTaskTarget) {
      diffs.push({
        field: 'dailyTaskTarget',
        before: String(existing.dailyTaskTarget),
        after: String(patch.dailyTaskTarget),
      });
    }
    if (
      patch.memberEmployeeIds &&
      patch.memberEmployeeIds.join(',') !== existing.memberEmployeeIds.join(',')
    ) {
      diffs.push({
        field: 'memberEmployeeIds',
        before: existing.memberEmployeeIds.join(', ') || 'None',
        after: patch.memberEmployeeIds.join(', ') || 'None',
      });
    }
    if (
      patch.assignedLocations &&
      patch.assignedLocations.join(',') !== existing.assignedLocations.join(',')
    ) {
      diffs.push({
        field: 'assignedLocations',
        before: existing.assignedLocations.join(', '),
        after: patch.assignedLocations.join(', '),
      });
    }

    const finalDiffs = diffs.length > 0 ? diffs : [{ field: 'pool', before: 'Previous', after: 'Updated' }];
    const cleanPatch = stripUndefinedDeep(patch as Record<string, unknown>);
    const locStr = (patch.assignedLocations ?? existing.assignedLocations).join(', ') || 'ALL';

    if (activeStaffUser.role !== 'Admin') {
      return enqueueApprovalRequest({
        category: 'WorkerPool',
        operation: 'Modify',
        targetCollection: 'workerPools',
        targetDocId: poolId,
        targetLabel: `${existing.poolCode} · ${patch.name ?? existing.name}`,
        organizationId: patch.organizationId ?? existing.organizationId,
        area: 'Worker Pools',
        location: locStr,
        reason,
        changes: finalDiffs,
        payload: cleanPatch,
        auditModule: 'Worker Pools',
      });
    }

    try {
      await updateDoc(doc(db, 'workerPools', poolId), {
        ...cleanPatch,
        updatedAt: serverTimestamp(),
      });
      await writeAuditEntry({
        area: 'Worker Pools',
        location: locStr,
        module: 'Worker Pools',
        actionType: 'Rectification',
        entityType: 'WorkerPool',
        entityId: poolId,
        entityLabel: `${existing.poolCode} · ${patch.name ?? existing.name}`,
        reason,
        changes: finalDiffs,
      });
      showToast(`Worker Pool ${existing.poolCode} updated.`, 'success');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `workerPools/${poolId}`);
    }
  };

  const deleteWorkerPool = async (poolId: string, reason: string): Promise<boolean> => {
    if (!activeStaffUser) return false;
    if (!permissions.canManageWorkerPools) {
      showToast('Current role cannot delete worker pools.', 'error');
      return false;
    }
    const existing = allWorkerPools.find((p) => p.id === poolId);
    if (!existing) return false;
    const locStr = existing.assignedLocations.join(', ') || 'ALL';

    if (activeStaffUser.role !== 'Admin') {
      return enqueueApprovalRequest({
        category: 'WorkerPool',
        operation: 'Delete',
        targetCollection: 'workerPools',
        targetDocId: poolId,
        targetLabel: `${existing.poolCode} · ${existing.name}`,
        organizationId: existing.organizationId,
        area: 'Worker Pools',
        location: locStr,
        reason,
        changes: [{ field: 'status', before: existing.status, after: 'Deleted' }],
        payload: { poolCode: existing.poolCode, name: existing.name },
        auditModule: 'Worker Pools',
      });
    }

    try {
      await deleteDoc(doc(db, 'workerPools', poolId));
      await writeAuditEntry({
        area: 'Worker Pools',
        location: locStr,
        module: 'Worker Pools',
        actionType: 'Delete',
        entityType: 'WorkerPool',
        entityId: poolId,
        entityLabel: `${existing.poolCode} · ${existing.name}`,
        reason,
        changes: [{ field: 'status', before: existing.status, after: 'Deleted' }],
      });
      showToast(`Worker Pool ${existing.poolCode} removed.`, 'info');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `workerPools/${poolId}`);
    }
  };

  const approveRequest = async (requestId: string, reviewNote = 'Approved by Admin'): Promise<boolean> => {
    if (!user || !workspace || !activeStaffUser) return false;
    if (!permissions.canApproveRequests) {
      showToast('Only Admin can approve pending requests.', 'error');
      return false;
    }
    const req = allApprovalRequests.find((r) => r.id === requestId);
    if (!req || req.status !== 'Pending') {
      showToast('Request is no longer pending review.', 'info');
      return false;
    }

    const p = req.payload || {};
    try {
      if (req.targetCollection === 'allowedUsers') {
        if (req.operation === 'Add') {
          const docId = req.targetDocId && req.targetDocId !== 'NEW' ? req.targetDocId : makeId('usr');
          const cleanOrgId = clampStr(p.organizationId || req.organizationId || 'ORG-PH-183', 48) || 'ORG-PH-183';
          const orgList = Array.isArray(p.allowedOrganizations) && p.allowedOrganizations.length > 0
            ? (p.allowedOrganizations as string[]).slice(0, 15)
            : [cleanOrgId];
          await setDoc(doc(db, 'allowedUsers', docId), {
            ownerId: user.uid,
            workspaceId: workspace.id,
            employeeId: clampStr(p.employeeId, 32),
            displayName: clampStr(p.displayName, 120),
            email: clampStr(p.email, 200),
            role: p.role,
            organizationId: cleanOrgId,
            allowedOrganizations: orgList,
            allowedAreas: Array.isArray(p.allowedAreas) ? (p.allowedAreas as string[]).slice(0, 15) : ['Daily Operations'],
            allowedLocations: Array.isArray(p.allowedLocations) ? (p.allowedLocations as string[]).slice(0, 15) : ['WH01'],
            allowedGroups: Array.isArray(p.allowedGroups) ? (p.allowedGroups as string[]).slice(0, 15) : ['ALL'],
            canModifyHeaders: Boolean(p.canModifyHeaders),
            canRectifyData: Boolean(p.canRectifyData),
            status: p.status === 'Suspended' ? 'Suspended' : 'Active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (req.operation === 'Modify') {
          const allowedUserKeys = [
            'employeeId', 'displayName', 'email', 'role', 'organizationId', 'allowedOrganizations',
            'allowedAreas', 'allowedLocations', 'allowedGroups', 'canModifyHeaders', 'canRectifyData', 'status',
          ];
          const patchObj: Record<string, unknown> = { updatedAt: serverTimestamp() };
          allowedUserKeys.forEach((k) => {
            if (p[k] !== undefined) patchObj[k] = p[k];
          });
          await updateDoc(doc(db, 'allowedUsers', req.targetDocId), patchObj);
        } else if (req.operation === 'Delete') {
          const targetUser = allowedUsers.find((u) => u.id === req.targetDocId);
          if (
            targetUser?.role === 'Admin' &&
            allowedUsers.filter((u) => u.role === 'Admin' && u.status === 'Active').length <= 1
          ) {
            showToast('Cannot delete the last active Admin account.', 'error');
            return false;
          }
          await deleteDoc(doc(db, 'allowedUsers', req.targetDocId));
        }
      } else if (req.targetCollection === 'workerPools') {
        if (req.operation === 'Add') {
          const docId = req.targetDocId && req.targetDocId !== 'NEW' ? req.targetDocId : makeId('pool');
          await setDoc(doc(db, 'workerPools', docId), {
            ownerId: user.uid,
            workspaceId: workspace.id,
            poolCode: clampStr(p.poolCode, 32),
            name: clampStr(p.name, 120),
            department: clampStr(p.department, 80) || 'Operations',
            shift: clampStr(p.shift, 64) || 'General Shift',
            organizationId: clampStr(p.organizationId || req.organizationId, 48) || organizationId,
            assignedAreas: Array.isArray(p.assignedAreas) ? (p.assignedAreas as string[]).slice(0, 15) : [],
            assignedLocations: Array.isArray(p.assignedLocations) ? (p.assignedLocations as string[]).slice(0, 15) : ['WH01'],
            supervisorEmployeeId: clampStr(p.supervisorEmployeeId, 32),
            memberEmployeeIds: Array.isArray(p.memberEmployeeIds) ? (p.memberEmployeeIds as string[]).slice(0, 30) : [],
            dailyTaskTarget: Math.max(0, Math.min(10000, Number(p.dailyTaskTarget) || 15)),
            status: p.status === 'Paused' ? 'Paused' : 'Active',
            notes: clampStr(p.notes, 300),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (req.operation === 'Modify') {
          const poolKeys = [
            'poolCode', 'name', 'department', 'shift', 'organizationId', 'assignedAreas',
            'assignedLocations', 'supervisorEmployeeId', 'memberEmployeeIds', 'dailyTaskTarget', 'status', 'notes',
          ];
          const patchObj: Record<string, unknown> = { updatedAt: serverTimestamp() };
          poolKeys.forEach((k) => {
            if (p[k] !== undefined) patchObj[k] = p[k];
          });
          await updateDoc(doc(db, 'workerPools', req.targetDocId), patchObj);
        } else if (req.operation === 'Delete') {
          await deleteDoc(doc(db, 'workerPools', req.targetDocId));
        }
      } else if (req.targetCollection === 'materials') {
        if (req.operation === 'Add') {
          const docId = req.targetDocId && req.targetDocId !== 'NEW' ? req.targetDocId : makeId('mat');
          await setDoc(doc(db, 'materials', docId), {
            ownerId: user.uid,
            workspaceId: workspace.id,
            ...p,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (req.operation === 'Modify') {
          await updateDoc(doc(db, 'materials', req.targetDocId), {
            ...p,
            updatedAt: serverTimestamp(),
          });
        } else if (req.operation === 'Delete') {
          await deleteDoc(doc(db, 'materials', req.targetDocId));
        }
      } else if (req.targetCollection === 'rmRegisters') {
        const regId = `reg_${user.uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
        const regSnap = await getDoc(doc(db, 'rmRegisters', regId));
        if (regSnap.exists()) {
          const curLots = ((regSnap.data() as { lots?: MaterialLotDoc[] }).lots ?? []) as MaterialLotDoc[];
          const nextLots =
            req.operation === 'Delete'
              ? curLots.filter((l) => l.id !== req.targetDocId)
              : curLots.map((l) => (l.id === req.targetDocId ? { ...l, ...(p as Partial<MaterialLotDoc>) } : l));
          await updateDoc(doc(db, 'rmRegisters', regId), {
            lots: nextLots,
            updatedAt: serverTimestamp(),
          });
        }
      } else if (req.targetCollection === 'warehouses' && req.operation === 'Add') {
        const docId = req.targetDocId && req.targetDocId !== 'NEW' ? req.targetDocId : makeId('wh');
        await setDoc(doc(db, 'warehouses', docId), {
          ownerId: user.uid,
          workspaceId: workspace.id,
          ...p,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (req.targetCollection === 'suppliers' && req.operation === 'Add') {
        const docId = req.targetDocId && req.targetDocId !== 'NEW' ? req.targetDocId : makeId('sup');
        await setDoc(doc(db, 'suppliers', docId), {
          ownerId: user.uid,
          workspaceId: workspace.id,
          ...p,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (req.targetCollection === 'formulas') {
        if (req.operation === 'Add') {
          const docId = req.targetDocId && req.targetDocId !== 'NEW' ? req.targetDocId : makeId('mfr');
          await setDoc(doc(db, 'formulas', docId), {
            ownerId: user.uid,
            workspaceId: workspace.id,
            ...p,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (req.operation === 'Modify') {
          await updateDoc(doc(db, 'formulas', req.targetDocId), {
            ...p,
            updatedAt: serverTimestamp(),
          });
        }
      } else if (req.targetCollection === 'purchaseOrders') {
        if (req.operation === 'Add') {
          const docId = req.targetDocId && req.targetDocId !== 'NEW' ? req.targetDocId : makeId('po');
          await setDoc(doc(db, 'purchaseOrders', docId), {
            ownerId: user.uid,
            workspaceId: workspace.id,
            ...p,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (req.operation === 'Modify') {
          await updateDoc(doc(db, 'purchaseOrders', req.targetDocId), {
            ...p,
            updatedAt: serverTimestamp(),
          });
        }
      } else if (req.targetCollection === 'headerConfigs') {
        const hdrId = `hdr_${user.uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
        await updateDoc(doc(db, 'headerConfigs', hdrId), {
          ...p,
          updatedAt: serverTimestamp(),
        });
      }

      const cleanNote = clampStr(reviewNote, 400) || 'Approved by Admin';
      const reviewedAtText = new Date().toLocaleString();
      await updateDoc(doc(db, 'approvalRequests', requestId), {
        status: 'Approved',
        reviewedByEmployeeId: clampStr(activeStaffUser.employeeId, 32) || 'EMP-001',
        reviewedByName: clampStr(activeStaffUser.displayName, 120) || 'Admin',
        reviewNote: cleanNote,
        reviewedAtText,
        updatedAt: serverTimestamp(),
      });

      await writeAuditEntry({
        area: req.area,
        location: req.location,
        module: 'Admin Approvals',
        actionType: 'ApprovalDecision',
        entityType: req.targetCollection,
        entityId: requestId,
        entityLabel: `${req.requestCode} · ${req.targetLabel}`,
        reason: `APPROVED (${req.operation}) by ${activeStaffUser.employeeId}: ${cleanNote} [Requested by ${req.requestedByEmployeeId}]`,
        changes: [
          { field: 'approvalStatus', before: 'Pending', after: 'Approved & Applied' },
          ...req.changes.slice(0, 10),
        ],
      });

      showToast(`Approved & applied ${req.requestCode} (${req.targetLabel}).`, 'success');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `approvalRequests/${requestId}`);
    }
  };

  const rejectRequest = async (requestId: string, reviewNote: string): Promise<boolean> => {
    if (!activeStaffUser) return false;
    if (!permissions.canApproveRequests) {
      showToast('Only Admin can reject pending requests.', 'error');
      return false;
    }
    const req = allApprovalRequests.find((r) => r.id === requestId);
    if (!req || req.status !== 'Pending') {
      showToast('Request is no longer pending review.', 'info');
      return false;
    }
    const cleanNote = clampStr(reviewNote, 400);
    if (!cleanNote) {
      showToast('Please enter a reason when rejecting a request.', 'error');
      return false;
    }
    try {
      await updateDoc(doc(db, 'approvalRequests', requestId), {
        status: 'Rejected',
        reviewedByEmployeeId: clampStr(activeStaffUser.employeeId, 32) || 'EMP-001',
        reviewedByName: clampStr(activeStaffUser.displayName, 120) || 'Admin',
        reviewNote: cleanNote,
        reviewedAtText: new Date().toLocaleString(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditEntry({
        area: req.area,
        location: req.location,
        module: 'Admin Approvals',
        actionType: 'ApprovalDecision',
        entityType: req.targetCollection,
        entityId: requestId,
        entityLabel: `${req.requestCode} · ${req.targetLabel}`,
        reason: `REJECTED (${req.operation}) by ${activeStaffUser.employeeId}: ${cleanNote} [Requested by ${req.requestedByEmployeeId}]`,
        changes: [{ field: 'approvalStatus', before: 'Pending', after: 'Rejected' }],
      });
      showToast(`Rejected ${req.requestCode}.`, 'info');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `approvalRequests/${requestId}`);
    }
  };

  const updateHeaderConfig = async (
    patch: Partial<Omit<HeaderConfigDoc, 'id' | 'ownerId' | 'workspaceId'>>,
    reason: string
  ): Promise<boolean> => {
    if (!user || !workspace || !activeStaffUser) return false;
    if (!permissions.canModifyHeaders) {
      showToast('Current role does not have Header Modification rights.', 'error');
      return false;
    }
    if (!reason.trim()) {
      showToast('Audit reason is required to modify headers.', 'error');
      return false;
    }

    const hdrId = `hdr_${user.uid}`.replace(/[^a-zA-Z0-9_\-]/g, '');
    const current = headerConfig ?? {
      id: hdrId,
      ...buildDefaultHeaderConfig(user.uid, workspace.id),
    };

    const nextConfig = {
      appTitle: clampStr(patch.appTitle ?? current.appTitle, 80) || 'Dharmendra',
      workspaceSubtitle: clampStr(patch.workspaceSubtitle ?? current.workspaceSubtitle, 120),
      entityHeaderLabel: clampStr(patch.entityHeaderLabel ?? current.entityHeaderLabel, 40),
      divisionHeaderLabel: clampStr(patch.divisionHeaderLabel ?? current.divisionHeaderLabel, 40),
      storeHeaderLabel: clampStr(patch.storeHeaderLabel ?? current.storeHeaderLabel, 40),
      reportFooterNote: clampStr(patch.reportFooterNote ?? current.reportFooterNote, 200),
      organizationNature: patch.organizationNature ?? current.organizationNature ?? 'Pharma',
      organizationId: clampStr(patch.organizationId ?? current.organizationId ?? 'ORG-PH-183', 48) || 'ORG-PH-183',
      requireAdminApprovalForData: Boolean(
        patch.requireAdminApprovalForData ?? current.requireAdminApprovalForData ?? false
      ),
      inventoryColumns: (patch.inventoryColumns ?? current.inventoryColumns).slice(0, 35),
      mfrColumns: (patch.mfrColumns ?? current.mfrColumns).slice(0, 20),
      updatedByEmployeeId: clampStr(activeStaffUser.employeeId, 32),
      lastReason: clampStr(reason, 400),
    };

    const diffs: AuditChangeDiff[] = [];
    if (nextConfig.requireAdminApprovalForData !== Boolean(current.requireAdminApprovalForData ?? false)) {
      diffs.push({
        field: 'requireAdminApprovalForData',
        before: String(Boolean(current.requireAdminApprovalForData ?? false)),
        after: String(nextConfig.requireAdminApprovalForData),
      });
    }
    if (nextConfig.organizationNature !== (current.organizationNature ?? 'Pharma')) {
      diffs.push({
        field: 'organizationNature',
        before: current.organizationNature ?? 'Pharma',
        after: nextConfig.organizationNature,
      });
    }
    if (nextConfig.organizationId !== (current.organizationId ?? 'ORG-PH-183')) {
      diffs.push({
        field: 'organizationId',
        before: current.organizationId ?? 'ORG-PH-183',
        after: nextConfig.organizationId,
      });
    }
    if (nextConfig.appTitle !== current.appTitle) {
      diffs.push({ field: 'appTitle', before: current.appTitle, after: nextConfig.appTitle });
    }
    if (nextConfig.workspaceSubtitle !== current.workspaceSubtitle) {
      diffs.push({
        field: 'workspaceSubtitle',
        before: current.workspaceSubtitle,
        after: nextConfig.workspaceSubtitle,
      });
    }
    if (nextConfig.entityHeaderLabel !== current.entityHeaderLabel) {
      diffs.push({
        field: 'entityHeaderLabel',
        before: current.entityHeaderLabel,
        after: nextConfig.entityHeaderLabel,
      });
    }
    if (nextConfig.divisionHeaderLabel !== current.divisionHeaderLabel) {
      diffs.push({
        field: 'divisionHeaderLabel',
        before: current.divisionHeaderLabel,
        after: nextConfig.divisionHeaderLabel,
      });
    }
    if (nextConfig.storeHeaderLabel !== current.storeHeaderLabel) {
      diffs.push({
        field: 'storeHeaderLabel',
        before: current.storeHeaderLabel,
        after: nextConfig.storeHeaderLabel,
      });
    }
    if (nextConfig.reportFooterNote !== current.reportFooterNote) {
      diffs.push({
        field: 'reportFooterNote',
        before: current.reportFooterNote,
        after: nextConfig.reportFooterNote,
      });
    }

    nextConfig.inventoryColumns.forEach((col) => {
      const prev = current.inventoryColumns.find((c) => c.key === col.key);
      if (prev && prev.label !== col.label) {
        diffs.push({ field: `invHeader.${col.key}`, before: prev.label, after: col.label });
      }
      if (prev && prev.visible !== col.visible) {
        diffs.push({
          field: `invAllowed.${col.key}`,
          before: prev.visible ? 'Allowed' : 'Hidden',
          after: col.visible ? 'Allowed' : 'Hidden',
        });
      }
    });

    nextConfig.mfrColumns.forEach((col) => {
      const prev = current.mfrColumns.find((c) => c.key === col.key);
      if (prev && prev.label !== col.label) {
        diffs.push({ field: `mfrHeader.${col.key}`, before: prev.label, after: col.label });
      }
      if (prev && prev.visible !== col.visible) {
        diffs.push({
          field: `mfrAllowed.${col.key}`,
          before: prev.visible ? 'Allowed' : 'Hidden',
          after: col.visible ? 'Allowed' : 'Hidden',
        });
      }
    });

    if (diffs.length === 0) {
      showToast('No header or organization profile changes detected.', 'info');
      return false;
    }

    if (requiresDataApproval) {
      return enqueueApprovalRequest({
        category: 'OperationalData',
        operation: 'Modify',
        targetCollection: 'headerConfigs',
        targetDocId: hdrId,
        targetLabel: `${nextConfig.appTitle} [${nextConfig.organizationId} · ${nextConfig.organizationNature}]`,
        organizationId: nextConfig.organizationId,
        area: 'Headers',
        location: `${nextConfig.organizationId} · ${activeStaffUser.allowedLocations.join(', ') || 'ALL'}`,
        reason,
        changes: diffs,
        payload: stripUndefinedDeep(nextConfig as Record<string, unknown>),
        auditModule: 'Headers',
      });
    }

    try {
      const hdrRef = doc(db, 'headerConfigs', hdrId);
      const snap = await getDoc(hdrRef);
      if (snap.exists()) {
        await updateDoc(hdrRef, {
          ...nextConfig,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(hdrRef, {
          ownerId: user.uid,
          workspaceId: workspace.id,
          ...nextConfig,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await writeAuditEntry({
        area: 'Header Governance',
        location: `${nextConfig.organizationId} · ${activeStaffUser.allowedLocations.join(', ') || 'ALL'}`,
        module: 'Headers',
        actionType: 'HeaderUpdate',
        entityType: 'HeaderConfig',
        entityId: hdrId,
        entityLabel: `${nextConfig.appTitle} [${nextConfig.organizationId} · ${nextConfig.organizationNature}]`,
        reason,
        changes: diffs,
      });
      showToast(`Saved ${diffs.length} header & organization change(s) with Audit Trail.`, 'success');
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `headerConfigs/${hdrId}`);
    }
  };

  const applyOrganizationProfile = async (
    nature: OrganizationNature,
    nextOrgId: string,
    orgName?: string,
    reason = 'Applied organization nature & ID profile'
  ): Promise<boolean> => {
    const profile = resolveOrganizationProfile(nature);
    const cleanId = clampStr(nextOrgId || profile.defaultOrgId, 48) || profile.defaultOrgId;
    const cols = buildColumnHeadersForNature(nature);
    return updateHeaderConfig(
      {
        organizationNature: nature,
        organizationId: cleanId,
        appTitle: clampStr(orgName || headerConfig?.appTitle || 'Dharmendra', 80) || 'Dharmendra',
        workspaceSubtitle: `${profile.defaultSubtitle} (${cleanId})`,
        entityHeaderLabel: cleanId,
        divisionHeaderLabel: profile.defaultDivisionLabel,
        storeHeaderLabel: profile.defaultStoreLabel,
        reportFooterNote: `${profile.defaultReportFooter} · Org ID: ${cleanId}`,
        inventoryColumns: cols.inventoryColumns,
        mfrColumns: cols.mfrColumns,
      },
      reason
    );
  };

  const value = useMemo<InventoryContextValue>(
    () => ({
      user,
      authReady,
      loadingData,
      workspace,
      warehouses,
      allWarehouses,
      suppliers: scopedSuppliers,
      materials,
      allMaterials,
      hasRegisterSheet,
      formulas: scopedFormulas,
      purchaseOrders: scopedPurchaseOrders,
      syncLogs: scopedSyncLogs,
      allowedUsers,
      activeStaffUser,
      permissions,
      accessDeniedReason,
      orgMismatchReason,
      orgProfile,
      organizationId,
      auditTrail: scopedAuditTrail,
      headerConfig,
      workerPools,
      allWorkerPools,
      approvalRequests,
      pendingApprovalsCount,
      workerAnalytics,
      poolAnalytics,
      toastMessage,
      clearToast,
      showToast,
      signIn: async () => {
        await signInWithGoogle();
      },
      signOut: async () => {
        await signOutUser();
      },
      loginAsStaffProfile,
      seedSampleWorkspace,
      loadAttachedInventoryAndMfrs,
      updateWorkspaceSettings,
      addWarehouse,
      addSupplier,
      addMaterialLot,
      importFromCatalog,
      updateMaterialQc,
      rectifyMaterialLot,
      deleteMaterialLot,
      updateFormula,
      rectifyFormula,
      createFormula,
      createPurchaseOrder,
      advancePurchaseOrderStatus,
      syncShopify,
      syncQuickBooks,
      sendUrgentReorderEmail,
      logActivity,
      addAllowedUser,
      updateAllowedUser,
      removeAllowedUser,
      createWorkerPool,
      updateWorkerPool,
      deleteWorkerPool,
      approveRequest,
      rejectRequest,
      updateHeaderConfig,
      applyOrganizationProfile,
    }),
    [
      user,
      authReady,
      loadingData,
      workspace,
      warehouses,
      allWarehouses,
      scopedSuppliers,
      materials,
      allMaterials,
      hasRegisterSheet,
      scopedFormulas,
      scopedPurchaseOrders,
      scopedSyncLogs,
      allowedUsers,
      activeStaffUser,
      permissions,
      accessDeniedReason,
      orgMismatchReason,
      orgProfile,
      organizationId,
      scopedAuditTrail,
      headerConfig,
      workerPools,
      allWorkerPools,
      approvalRequests,
      pendingApprovalsCount,
      workerAnalytics,
      poolAnalytics,
      toastMessage,
    ]
  );

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
};

export function useInventory() {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory must be used within InventoryProvider');
  return ctx;
}
