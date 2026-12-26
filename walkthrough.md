# Security Summary

This walkthrough documents the production hardening pass applied to **Dharmendra.ai Studio ERP** while preserving 100% of the existing frontend layout, modules, navigation, and workflows.

### Reviewed Areas
- Environment & startup validation (`server/envConfig.ts`, `.env.example`, `.gitignore`, `render.yaml`)
- Authentication, sessions, cookies & lockout (`server/erpStore.ts`, `server/erpRoutes.ts`, `server/rootControlRoutes.ts`)
- Rate limiting & proxy trust (`server/rateLimiter.ts`, `server.ts`)
- Cryptographic E-Sign service (`server/esignService.ts`, `server/enterprisePlatformRoutes.ts`)
- Encrypted multi-tenant backup & recovery (`server/backupService.ts`, `server/erpRoutes.ts`)
- PostgreSQL / Supabase migrations & precision adapter (`supabase/migrations/001`–`004`, `server/pgAdapter.ts`)

### Issues Found & Status

| Issue | Impact | Status |
| --- | --- | --- |
| Predictable date-based root password (`DDMMYYYY`) in backend store and root re-auth | Anyone knowing the current date could bypass root login or purge controls | **Resolved** — completely removed from `erpStore.ts` and `rootControlRoutes.ts`; bootstrap now requires explicit env credentials or generates a random locked password forcing reset. |
| Ephemeral production session secret fallback & hardcoded root email/mobile | Restarting production invalidated sessions; privileged identity appeared in source code | **Resolved** — production startup now throws loudly if `SESSION_SECRET`, `BACKUP_ENCRYPTION_KEY`, or `DATABASE_URL` is missing or weak; zero hardcoded privileged emails/phones remain in `envConfig.ts`. |
| Parallel login race condition against 3-attempt / 3-hour lockout | Concurrent requests could race past failed-attempt counters | **Resolved** — added atomic `withLoginLock` mutex in `erpStore.ts` and `SELECT ... FOR UPDATE` in PostgreSQL migration `004`. |
| Raw `X-Forwarded-For` IP handling in memory rate limiter | Attackers could spoof headers to evade rate limits | **Resolved** — rate limiter now uses Express `req.ip` governed by `TRUST_PROXY_HOPS` with a pluggable distributed store interface. |
| Missing server-side cryptographic binding on E-Sign approvals | Post-approval document changes could go undetected | **Resolved** — approvals now compute canonical SHA-256 hashes and HMAC-SHA256 signature proofs; any 1-byte mutation fails verification. |
| Unencrypted or cross-tenant backup risk | Plaintext snapshots exposed data across tenants or lacked integrity checks | **Resolved** — backups use AES-256-GCM encryption, SHA-256 integrity checks, strict `organisation_id` checks, and automatic pre-restore safety snapshots. |
| Dependency advisories in `xlsx@0.18.5` (2 high) | Prototype pollution / ReDoS risks on untrusted Excel uploads | **Needs Follow-Up** — preserved to avoid breaking existing Excel import/export; restrict uploads to trusted admins and plan migration to a patched parser. |
| Live PostgreSQL / Redis credentials not yet provisioned | Database and distributed rate limiter run in local dev/memory mode inside this sandbox | **Needs Follow-Up** — migrations `001`–`004` and honest `PENDING_CREDENTIALS` status are ready for staging/production cutover. |

### Safeguards Verified
- Production startup rejects missing/weak `SESSION_SECRET`, `BACKUP_ENCRYPTION_KEY`, and `DATABASE_URL`.
- Session cookies use `HttpOnly; Secure; SameSite=None; Partitioned`, with `Origin`/header CSRF verification on cookie-backed state changes, key rotation (`SESSION_PREVIOUS_SECRETS`), and server-side revocation on `/api/auth/logout`.
- `npm run build` compiles both client assets and standalone backend bundle (`dist-server/server.js`) launched via `npm start`.
- `NUMERIC(18,4)` sanitizer (`toNumeric18_4`) eliminates JavaScript floating-point drift.

---

## PoC Verification

All checks below are automated in `server/securityHardening.test.ts` and verified with `npm run test:security`:

1. **Daily Root Password Removal**
   - *Action:* Inspect `erpStore` module exports and raw `server/erpStore.ts` source for `isValidDailyRootPassword` and `getCurrentDailyRootPassword`.
   - *Result:* Neither symbol exists in exports or source code.

2. **Production Secret Gate & Session Key Rotation**
   - *Action:* Call `loadAndValidateEnv()` with `APP_ENV=production` and missing `SESSION_SECRET`, `BACKUP_ENCRYPTION_KEY`, and `DATABASE_URL`; then sign a token with `v1`, verify it under `v2` with `SESSION_PREVIOUS_SECRETS=v1`, mutate one character, and re-verify after retiring `v1`.
   - *Result:* Production startup throws immediately when required secrets are missing; rotated tokens validate during the overlap window; tampered tokens and retired-key tokens return `null`.

3. **Parallel Lockout Serialization**
   - *Action:* Dispatch two concurrent async tasks under `withLoginLock('usr-race-test', ...)`.
   - *Result:* Execution order is strictly `['start-1', 'end-1', 'start-2', 'end-2']`, preventing overlapping attempt counter updates.

4. **Rate Limit Threshold Enforcement**
   - *Action:* Send 3 sequential requests from IP `198.51.100.10` and 1 request from `198.51.100.20` against a policy of `maxRequests: 2`.
   - *Result:* Requests 1 and 2 pass; request 3 returns HTTP `429`; the distinct IP passes independently.

5. **E-Sign Tamper Invalidation**
   - *Action:* Sign `{ poNumber: 'PO-2026-001', amount: '12500.0000' }` with `createFormalSignatureProof()`, verify unchanged, then mutate `amount` to `'12500.0001'` and re-verify.
   - *Result:* Unchanged document returns `valid: true`; 1-digit mutation returns `valid: false` and `documentIntegrityIntact: false`.

6. **Encrypted Cross-Tenant Backup Isolation**
   - *Action:* Snapshot Org A (`ORG-TEST-A`), verify ciphertext contains neither Org A nor Org B plaintext names, attempt restoring Org A's backup into Org B, restore into Org A, then flip a byte of ciphertext and re-verify.
   - *Result:* Cross-tenant restore throws `Tenant mismatch`; restoring Org A leaves Org B's live update intact; tampered ciphertext fails `verifyTenantBackup()` cleanly.
