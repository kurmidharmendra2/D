# Security Hardening & Enterprise Architecture Report
**Application:** Dharmendra.ai Studio ERP  
**Scope:** Critical Production Hardening, Security Remediation & PostgreSQL/Supabase Architecture Upgrade  
**UI Preservation:** 100% — zero layout, navigation, styling, theme, or module removals.

---

## 1. Executive Summary & Honest Production Readiness Status

| Area | Status | Notes |
| --- | --- | --- |
| Authentication & Secret Hardening | **Implemented & Verified** | Predictable date-based root password removed; hardcoded privileged identities removed; strict production startup checks enforce `SESSION_SECRET`, `BACKUP_ENCRYPTION_KEY`, and `DATABASE_URL`. |
| Session Cookies, Rotation & Revocation | **Implemented & Verified** | `HttpOnly; Secure; SameSite=None; Partitioned` cookies, Origin/header CSRF protection on cookie-backed mutations, `SESSION_PREVIOUS_SECRETS` key rotation, and `/api/auth/logout` revocation. |
| Atomic 3-Attempt / 3-Hour Lockout | **Implemented & Verified** | Process-level `withLoginLock` mutex prevents parallel race bypass on JSON dev store; PostgreSQL `record_failed_login_attempt` uses `SELECT ... FOR UPDATE`. |
| Distributed-Ready Rate Limiting | **Implemented (Redis Pending)** | Uses Express `req.ip` respecting `TRUST_PROXY_HOPS`. Falls back to memory store with startup warning until `REDIS_URL` is configured. |
| Formal Cryptographic E-Sign | **Implemented (Server HMAC)** | Server-side HMAC-SHA256 bound to org, user, record, version, canonical SHA-256 document hash, and meaning. Any 1-byte mutation invalidates verification. External CA DSC / Aadhaar eSign integration requires vendor credentials. |
| Encrypted Tenant Backup & Recovery | **Implemented & Verified** | AES-256-GCM encrypted per-tenant snapshots, SHA-256 integrity checks, cross-tenant restore rejection, and mandatory pre-restore safety snapshot. |
| PostgreSQL / Supabase Migrations | **SQL Ready (`PENDING_CREDENTIALS`)** | Version-controlled migrations `001`–`004` created with `NUMERIC(18,4)`, composite tenant unique constraints, `FORCE ROW LEVEL SECURITY`, immutable triggers, and atomic PL/pgSQL functions. Live DB cutover awaits `DATABASE_URL`. |
| Production Build & Runtime | **Configured** | `npm run build` compiles client + backend (`dist-server/server.js`); `npm start` runs compiled Node server on `process.env.PORT`. |

**Overall Production Cutover Status:** **Ready for Staging Cutover (Pending External Credentials)**  
Do **not** open to regulated production traffic until external credentials (`DATABASE_URL`, `SESSION_SECRET`, `BACKUP_ENCRYPTION_KEY`, `SIGNING_KEY_REFERENCE`, `REDIS_URL`, `SUPER_DEV_EMAIL`, `SENTRY_DSN`) are configured, migrations `001`–`004` are applied to managed PostgreSQL/Supabase with PITR enabled, and `xlsx@0.18.5` mitigation is addressed.

---

## 2. Database Migration Instructions (PostgreSQL 15+ / Supabase)

1. Provision a PostgreSQL 15+ database (Supabase Pro+ recommended for automated WAL archiving & Point-in-Time Recovery).
2. Configure `DATABASE_URL` (pooled) and `DIRECT_DATABASE_URL` (direct migration connection) in your secret manager.
3. Run the numbered migrations in strict order:
   ```bash
   psql "$DIRECT_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/001_core_multi_tenant_schema.sql
   psql "$DIRECT_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/002_rls_and_tenant_isolation.sql
   psql "$DIRECT_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/003_immutable_audit_and_esign.sql
   psql "$DIRECT_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/004_atomic_transactions_and_lockout.sql
   ```
4. Configure application DB credentials to connect as the non-superuser `erp_app_user` role (never `postgres` or a role with `BYPASSRLS`).
5. Verify RLS & immutable triggers:
   - Run a query without setting `app.organisation_id` — zero tenant rows must be returned.
   - Attempt `UPDATE audit_logs SET reason_for_change = 'x'` — PostgreSQL must raise `42501 SECURITY VIOLATION`.

*Note on Cloud SQL:* An eligibility check for Google Cloud SQL Developer Edition in this project's region (`asia-east1`) returned `REGION_NOT_SUPPORTED`. Migrations target standard PostgreSQL 15+ / Supabase directly.

---

## 3. Deployment Guide (Render Backend + Cloudflare Pages Frontend)

### Backend API (`render.yaml`)
1. Connect the repository to Render using `render.yaml` (`buildCommand: npm ci && npm run build`, `startCommand: npm start`, `healthCheckPath: /api/health`).
2. Set every `sync: false` variable in the Render Dashboard:
   - `SESSION_SECRET` (minimum 32-char CSPRNG random string)
   - `SESSION_PREVIOUS_SECRETS` (comma-separated old secrets during rotation windows only)
   - `BACKUP_ENCRYPTION_KEY` (minimum 32-char CSPRNG random string — store offline recovery copy)
   - `DATABASE_URL` and `DIRECT_DATABASE_URL`
   - `REDIS_URL` (for multi-instance synchronized rate limiting)
   - `SIGNING_KEY_REFERENCE` (KMS / HSM key reference for E-Sign proofs)
   - `ALLOWED_ORIGINS` (exact production frontend origin)
   - `SUPER_DEV_EMAIL`, `SUPER_DEV_MOBILE`, `SUPER_DEV_INITIAL_PASSWORD` (optional bootstrap; rotate immediately after first sign-in)
   - `SENTRY_DSN` (optional error tracking)
3. Keep `TRUST_PROXY_HOPS=1` on Render so `req.ip` reflects the real client IP without trusting spoofed headers.

### Frontend SPA (Cloudflare Pages)
- Build command: `npm run build:client`
- Output directory: `dist`
- Set API base / proxy rule forwarding `/api/*` to the Render backend URL so cookies (`SameSite=None; Secure; HttpOnly; Partitioned`) and CORS origins align cleanly.

---

## 4. Rollback Plan & Backup / PITR Notes

- **Application Rollback:** Render retains prior container builds; disable `autoDeploy` (`autoDeploy: false` in `render.yaml`) and roll back to the previous healthy release if `/api/health` or smoke tests fail.
- **Session Key Rotation Rollback:** Place the previous `SESSION_SECRET` inside `SESSION_PREVIOUS_SECRETS` before promoting a new key so active sessions remain valid during cutover.
- **Database Rollback & PITR:** Enable WAL archiving / Point-in-Time Recovery (PITR) on Supabase Pro+ or your managed PostgreSQL provider. Free database tiers do **not** guarantee PITR.
- **Tenant Snapshot Rollback:** Before restoring any tenant backup via `POST /api/admin/backups/:backupId/restore`, the server automatically writes a `PRE_RESTORE_SAFETY` AES-256-GCM snapshot so the restore itself is reversible without impacting other tenants.

---

## 5. Regulatory Compliance Gap Assessment

> **Important:** Technical safeguards in software **never** constitute automatic legal or regulatory compliance. Formal compliance requires SOPs, infrastructure qualification (IQ/OQ/PQ), independent security audits, and legal sign-off.

| Framework | Implemented Technical Controls | Remaining Gaps / External Requirements |
| --- | --- | --- |
| **India IT Act 2000 & Rules** | Server-timestamped HMAC-SHA256 signature binding, SHA-256 document hashing, tamper detection, append-only audit trail schema. | External Certifying Authority (CA) DSC / Aadhaar eSign API integration required for legally recognized electronic signatures; formal retention policy. |
| **FDA 21 CFR Part 11** | Unique user IDs, atomic lockout, password re-auth, signature meaning & binding, tamper-evident audit schema with `reason_for_change` and `ip_or_device_info`. | Live PostgreSQL immutable audit deployment, mandatory TOTP/MFA enrollment UX, formal Computer System Validation (CSV / IQ/OQ/PQ), signed SOPs. |
| **EU GMP Annex 11** | Hash-chained audit log schema, RBAC hierarchy, encrypted backup/verify/restore with pre-restore safety snapshot, decimal-safe `NUMERIC(18,4)`. | Periodic backup restore drills in staging, validated vendor SLA with PITR, independent penetration test. |
| **US ESIGN / UETA** | Immutable record linkage, canonical JSON SHA-256 hash verification, signer identity binding. | Explicit user electronic-records consent disclosure & copy-retention workflow. |

---

## 6. Remaining-Risk Register

| Risk ID | Item | Severity | Mitigation / Next Step |
| --- | --- | --- | --- |
| R-01 | `DATABASE_URL` not yet attached (`PENDING_CREDENTIALS`) | High | Provision PostgreSQL/Supabase, run migrations `001`–`004`, attach `pg` Pool to `runWithTenantContext`. |
| R-02 | `REDIS_URL` not yet attached | Medium | Provision Redis (e.g., Upstash/Render Redis) and wire driver via `setDistributedRateLimitStore` before scaling past 1 backend instance. |
| R-03 | `xlsx@0.18.5` (2 high advisories in SheetJS npm release) | High | Upstream patched versions are not distributed on public npm. Restrict Excel imports to authenticated admins, validate file size/MIME, and plan migration to `exceljs` or commercial SheetJS build. |
| R-04 | Dev transitive advisories (`glob`/`minimatch` via eslint/vite-plugin-pwa) | Low | Monitor upstream updates; dev/build-time tooling only. |
| R-05 | External CA DSC / Aadhaar eSign & HSM signing key | Medium | Replace local HMAC signing secret with cloud KMS/HSM (`SIGNING_KEY_REFERENCE`) or accredited CA DSC/eSign provider when legal signing is required. |
| R-06 | Legacy `server/data/*.json` local runtime snapshots | Medium | Excluded from Git via `.gitignore`; scrub/archive and retire JSON store once live PostgreSQL cutover completes. |
| R-07 | MFA enrollment & TOTP verification UX | Medium | `mfa_enabled` and `mfa_secret_encrypted` columns are provisioned; add TOTP enrollment modal in a subsequent UI-approved sprint. |

---

## 7. UI Preservation & Regression Checklist

- [x] Zero frontend UI files redesigned or removed.
- [x] All existing sidebar modules, routes, and Module 12 Root Control Centre preserved.
- [x] All RBAC checks, privilege matrices, and tenant switching preserved.
- [x] `/api/health` preserves backward compatibility while reporting honest `postgres` and `rateLimiter` readiness.
- [x] E-Sign endpoints preserve existing request/response fields while appending cryptographic `proof` metadata.
