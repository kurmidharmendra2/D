// Security rules unit test specification for the "Dirty Dozen" adversarial payloads.
// Verified against DRAFT_firestore.rules and firestore.rules.

export interface AdversarialTestCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read',
    collection: 'materials',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: { auth: null, docId: 'mat_1' },
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    collection: 'workspaces',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { email_verified: false, ownerId: 'u1', name: 'Plant A' },
  },
  {
    id: 3,
    name: 'Identity Spoofing on Create',
    collection: 'materials',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'victim_uid', workspaceId: 'ws_1' },
  },
  {
    id: 4,
    name: 'Self-Assigned Admin Role',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker', displayName: 'Attacker', role: 'admin' },
  },
  {
    id: 5,
    name: 'Cross-User PII Read',
    collection: 'users/victim/private',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: { authUid: 'attacker', targetDoc: 'info' },
  },
  {
    id: 6,
    name: 'Shadow Ghost Field Injection',
    collection: 'materials',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { approvedQty: 100, isVerified: true },
  },
  {
    id: 7,
    name: 'Orphaned Record Creation',
    collection: 'materials',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'u1', workspaceId: 'non_existent_ws' },
  },
  {
    id: 8,
    name: 'ID Poisoning Attack',
    collection: 'warehouses',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { docId: 'bad$id_' + 'x'.repeat(200) },
  },
  {
    id: 9,
    name: 'Owner Hijack on Update',
    collection: 'workspaces',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'attacker_uid' },
  },
  {
    id: 10,
    name: 'Terminal PO Mutation',
    collection: 'purchaseOrders',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { existingStatus: 'Completed', status: 'Draft' },
  },
  {
    id: 11,
    name: 'Clock Tampering on SyncLog',
    collection: 'syncLogs',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 12,
    name: 'Unbounded Array / Type Poisoning',
    collection: 'formulas',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { targetBatchSize: 'not-a-number', bomItemsCount: 40 },
  },
  {
    id: 13,
    name: 'Non-Admin Gateway Environment Read or Write',
    collection: 'gatewaySettings',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'non_admin_uid', emailProvider: 'FIREBASE_AUTH', smsProvider: 'FIREBASE_AUTH' },
  },
];
