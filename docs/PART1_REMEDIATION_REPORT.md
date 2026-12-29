# Dharmendra.ai Studio ERP — Part 1 Critical Remediation Report

## 1. Critical Issues Discovered
1. **Monolithic Mutation Engine**: `server/erpMutations.ts` was 8,315 lines containing 133 action handlers in a single switch statement, raising maintenance and regression risk.
2. **Vercel Production Secret Fallback**: In `server/envConfig.ts`, missing/weak `SESSION_SECRET` and `BACKUP_ENCRYPTION_KEY` only threw fatal startup errors when `STRICT_PRODUCTION_SECRETS=true`, permitting fallback to ephemeral/local secrets in Vercel Production if that flag was omitted.
3. **Regular User Password Change Session & Reuse Gap**: In `server/erpRoutes.ts` (`POST /api/auth/change-password`), standard ERP users could reuse their current password if it had not yet been pushed into `passwordHistory`, and other active sessions for that user were not revoked on password change (unlike root password rotation).
4. **Missing Cross-Origin State-Changing Request Rejection (CSRF)**: In `server/app.ts`, requests carrying an untrusted `Origin` header were blocked for `OPTIONS` preflight, but non-`OPTIONS` state-changing methods (`POST`, `PUT`, `PATCH`, `DELETE`) were allowed through to route handlers.
5. **Duplicate GL Line & Invalid Stock Transfer Gaps**: `createGlEntry` accepted repeated postings of the exact same explicit `(entryNumber, accountCode, debit, credit)` within an organisation, and `transferStockStore` lacked an allowlist check on `toStore` and a no-op guard for identical source/destination store + bin.
6. **Dual-Persistence Architecture (Split-Brain)**: Core ERP routes/persistence target Supabase PostgreSQL (`server/pgAdapter.ts`, `server/erpStore.ts`, `supabase/migrations/001`–`013`), while `src/lib/firebase.ts` and `src/context/InventoryContext.tsx` still connect directly to Firebase Firestore collections.

## 2. Issues Fixed
- **Backend Domain Modularization**: Split all 133 mutation actions from `server/erpMutations.ts` verbatim into 5 typed domain modules under `server/domains/{mm,fico,qm,hcm,governance}/` with shared error/context types in `server/domains/shared.ts`. Reduced `server/erpMutations.ts` from 8,315 lines to a 229-line thin orchestrator with zero endpoint, payload, RBAC, Maker-Checker, or audit-trail changes.
- **Fail-Closed Secrets in Vercel Production**: Updated `server/envConfig.ts` so `VERCEL_ENV=production` (outside `test`) always requires valid 32+ character `SESSION_SECRET` and `BACKUP_ENCRYPTION_KEY` and refuses to fall back to `/tmp/.local-secrets.json`.
- **Session Revocation & Current-Password Reuse Block**: Updated `POST /api/auth/change-password` in `server/erpRoutes.ts` to reject matching the current `passwordHash`, revoke all other active sessions (`revokedSessionIds` + `activeSessions.revokedAt`), and log the count of revoked sessions in the audit trail.
- **Cross-Origin CSRF/Origin Guard**: Updated `/api` middleware in `server/app.ts` to return HTTP 403 `CSRF_ORIGIN_BLOCKED` for state-changing requests carrying a disallowed `Origin` header while keeping same-origin, allowed `FRONTEND_URL`, and no-`Origin` requests unaffected.
- **GL Idempotency & Stock Transfer Guards**: Updated `createGlEntry` to reject exact duplicate `(entryNumber, accountCode, debit, credit)` lines with HTTP 409 `ConflictError` (preserving multi-line paired double-entry journals), and updated `transferStockStore` to validate `toStore` against the 9 canonical `StoreType` values and reject identical source/destination store+bin no-op transfers.

## 3. Files Modified & Created
- **Created**:
  - `server/domains/shared.ts`
  - `server/domains/mm/mmMutations.ts` & `server/domains/mm/index.ts` (31 actions)
  - `server/domains/fico/ficoMutations.ts` & `server/domains/fico/index.ts` (16 actions)
  - `server/domains/qm/qmMutations.ts` & `server/domains/qm/index.ts` (29 actions)
  - `server/domains/hcm/hcmMutations.ts` & `server/domains/hcm/index.ts` (29 actions)
  - `server/domains/governance/governanceMutations.ts` & `server/domains/governance/index.ts` (28 actions)
  - `server/part1Remediation.test.ts`
  - `docs/PART1_REMEDIATION_REPORT.md`
- **Modified**:
  - `server/erpMutations.ts` (now 229-line orchestrator re-exporting `BadRequestError`, `ConflictError`, `ForbiddenError`, `executeServerErpMutation`, and `resolveMutationDomain`)
  - `server/envConfig.ts` (fail-closed production secrets on Vercel Production)
  - `server/app.ts` (cross-origin state-changing CSRF/Origin rejection)
  - `server/erpRoutes.ts` (current-password reuse block + session revocation on standard user password change)

## 4. Database Changes
- No schema migrations were altered, dropped, or reset.
- No existing data in `server/data/erp-store.json` was modified or deleted.
- Verified `supabase/migrations/002_rls_and_tenant_isolation.sql` enforces `FORCE ROW LEVEL SECURITY` with transaction-scoped `app.organisation_id` / `app.is_super_developer` policies across 34 tenant tables.
- Confirmed `localDevStoreAllowed` in `server/envConfig.ts` is strictly `!isProduction && !isVercelRuntime`; Vercel Production never falls back to `LOCAL_DEV_STORE`.

## 5. Authentication & Security Improvements
- Fail-closed production secret enforcement for `SESSION_SECRET` and `BACKUP_ENCRYPTION_KEY` in Vercel Production.
- Regular user password rotation now matches root rotation by rejecting the current password and revoking all other active sessions.
- Disallowed cross-origin state-changing API requests (`POST`/`PUT`/`PATCH`/`DELETE`) are blocked with HTTP 403 `CSRF_ORIGIN_BLOCKED`.
- Verified predictable/date-based root passwords remain permanently removed (`DailyRootPwd=REMOVED`), 3-failure 3-hour lockout active, AES-256-GCM versioned MFA secrets enforced, and `HttpOnly; Secure; SameSite=None; Partitioned` cookies used for iframe compatibility.
- Super-Super Admin provisioning, replay-protected TOTP MFA, single-use recovery codes, and append-only `rootSecurityEvents` verified by automated test suite (26/26 passed).

## 6. SOP / EDMS & LMS Corrections
- Previously implemented Method A (structured in-ERP SOP authoring without file upload) vs Method B (PDF/DOCX upload, max 10 MB, binary signature check, XSS HTML sanitization, SHA-256 checksum verification), revision preservation, historical training tagging, and removal of blank/fallback employee training assignments all remain intact and verified by `server/erpMasterAudit.test.ts` (10/10 passed).

## 7. API Compatibility Status
- **100% backward compatible**: All API routes, request/response payloads, status codes, `executeServerErpMutation` signature, error classes (`BadRequestError`, `ConflictError`, `ForbiddenError`), RBAC checks, Maker-Checker rules, and audit trails are preserved.
- Zero UI, CSS, layout, typography, or navigation changes were made.

## 8. Tests Actually Executed (All Passed)
- `npm run build:server && npm run build:vercel` — passed (`dist-server/server.js`, `dist-server/api-app.js`).
- `npx tsx server/part1Remediation.test.ts` — passed (6/6 assertions).
- `npx tsx server/erpMasterAudit.test.ts` — passed (10/10).
- `npx tsx server/vivaProe.test.ts` — passed.
- `npx tsx server/invalidResponseFix.test.ts` — passed (10/10).
- `npx tsx server/permanentPersistence.test.ts` — passed (10/10).
- `npx tsx server/orgRegistrationSession.test.ts` — passed (12/12).
- `npx tsx server/rootAuthSecurity.test.ts` — passed (26/26).
- `npx tsx server/securityRemediation.test.ts` — passed (12/12).
- `npm run test:security` — passed (8/8).
- `npm run test:integrity` — passed.
- `npx tsx server/p2pBackbone.test.ts` — passed (12/12).
- `npx tsx server/ppPiLifecycle.test.ts` — passed (11/11).
- `npx tsx server/sdO2cLifecycle.test.ts` — passed (12/12).
- `npx tsx server/wmEwmGmp.test.ts` — passed (12/12).
- `npx tsx server/foundations.test.ts` — passed (9/9).

## 9. Tests Remaining Pending
- Live end-to-end tests against a provisioned **Supabase PostgreSQL** instance (transaction pooler, TLS, migrations `001`–`013`, `FORCE RLS`, concurrent writes, and backup/restore).
- Live **Vercel Production** smoke tests (`POST /api/auth/login-password`, `GET /api/auth/organisations`, CSRF headers, cookie persistence, and cold-start timings).
- End-to-end browser verification of the separate Firestore-backed legacy inventory flows (`src/context/InventoryContext.tsx`).

## 10. Remaining Critical Blockers
1. **No Live `DATABASE_URL` in This Environment**: Live Supabase PostgreSQL connectivity (`SELECT 1`, migrations, RLS, and production persistence) cannot be verified until a valid Supabase PostgreSQL connection string is configured in the deployment environment.
2. **Required Vercel Production Secrets**: `SESSION_SECRET` (32+ chars), `BACKUP_ENCRYPTION_KEY` (32+ chars), and `DATABASE_URL` must be configured in Vercel Production; startup now intentionally fails closed if missing.
3. **Dual-Persistence Consolidation Decision**: `src/lib/firebase.ts` and `src/context/InventoryContext.tsx` still use Firebase Firestore separately from the core PostgreSQL ERP backend and require an explicit migration plan before decommissioning either store.
4. **Further `server/erpRoutes.ts` Modularization**: Route handlers in `server/erpRoutes.ts` (6,320 lines) remain centralized in one file; domain route extraction can follow safely in Part 2 alongside live PostgreSQL verification.
