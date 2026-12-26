# Security Specification — Pharma & Manufacturing Inventory Operations

## 1. Data Invariants
1. **Identity Isolation**: Every workspace, warehouse, supplier, material lot, formula record, purchase order, and sync log document belongs to a single verified `ownerId` (`request.auth.uid`), with optional bootstrapped admin override for `kurmidharmendra2@gmail.com` (`email_verified == true`).
2. **PII Separation**: User email addresses are stored exclusively in `/users/{userId}/private/info` and readable/writable only by the owner (`request.auth.uid == userId`) or verified admin. Public `/users/{userId}` profiles exclude email/phone/address and forbid self-assigning `admin` role.
3. **Parent Workspace Integrity**: Every child entity (`warehouses`, `suppliers`, `materials`, `formulas`, `purchaseOrders`, `syncLogs`) validates on creation that `workspaceId` exists and belongs to `request.auth.uid`.
4. **Immutable Ownership & Temporal Integrity**: `ownerId`, `workspaceId`, and `createdAt` are immutable on update; `createdAt` and `updatedAt` must equal `request.time`.
5. **Terminal State Locking on Purchase Orders**: Once a PurchaseOrder reaches `status == 'Completed'`, non-admin users cannot mutate it further.
6. **Bounded Arrays & Strict String Sizes**: Every string enforces `size() <= maxLength`; `apiSlots` is capped at `<= 5`, `bomItems` at `<= 30`, and `items` on POs at `<= 25`.
7. **Controlled User Allowlist (`allowedUsers`)**: Authorized staff entries (Employee ID, role, areas, locations, groups) are readable only by the workspace owner, verified admin, or the matching verified email user; only the workspace owner or admin can create, update, or suspend entries.
8. **Immutable Audit Trail (`auditTrail`)**: Audit entries for data rectification, header modification, QC release, and access control enforce `allow update: if false; allow delete: if false;` so history cannot be altered or purged.
9. **Header Configuration Governance (`headerConfigs`)**: Header label renames and allowed-column visibility updates require verified ownership/admin and bounded column arrays (`<= 35` inventory columns, `<= 20` MFR columns).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: Read `/materials/mat-1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Create `/workspaces/ws-1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: Create `/materials/mat-2` with `ownerId: "victim-uid"` -> `PERMISSION_DENIED`.
4. **Self-Assigned Admin Role**: Create `/users/attacker` with `role: "admin"` -> `PERMISSION_DENIED`.
5. **Cross-User PII Read**: Read `/users/victim/private/info` or `/allowedUsers/access-1` as an unrelated `attacker` -> `PERMISSION_DENIED`.
6. **Shadow Ghost Field Injection**: Update `/materials/mat-1` adding `{ isVerified: true }` -> `PERMISSION_DENIED`.
7. **Orphaned Record Creation**: Create `/materials/mat-3` referencing non-existent `workspaceId: "fake-ws"` -> `PERMISSION_DENIED`.
8. **ID Poisoning Attack**: Create `/warehouses/` with 300-character document ID containing `$` -> `PERMISSION_DENIED`.
9. **Owner Hijack on Update**: Update `/workspaces/ws-1` changing `ownerId` to `"attacker"` -> `PERMISSION_DENIED`.
10. **Terminal PO Mutation**: Update `/purchaseOrders/po-1` when existing `status == "Completed"` -> `PERMISSION_DENIED`.
11. **Clock Tampering & Audit Trail Tampering**: Create `/auditTrail/aud-1` with backdated `createdAt`, or update/delete any existing `/auditTrail/aud-1` -> `PERMISSION_DENIED`.
12. **Unbounded Array / Type Poisoning**: Update `/formulas/f-1` with `bomItems` of 40 elements or `/headerConfigs/h-1` with 50 columns -> `PERMISSION_DENIED`.
