# Supabase PostgreSQL Setup, Migration & Production Deployment Guide

## 1. Required Environment Variables
Configure these in your hosting platform's Secrets Manager (or local gitignored `.env`). Never commit real values.

| Variable | Required in Prod | Purpose |
| :--- | :--- | :--- |
| `APP_ENV` | Yes (`production`) | Enables production runtime mode. |
| `STRICT_PRODUCTION_SECRETS` | Yes (`true` on external prod) | Enforces hard fail-closed startup unless `SESSION_SECRET`, `BACKUP_ENCRYPTION_KEY`, `DATABASE_URL`, and verified PostgreSQL connectivity are present. |
| `DATABASE_URL` | Yes | Pooled PostgreSQL connection string (`postgresql://...`). |
| `DIRECT_DATABASE_URL` | Recommended | Direct (non-pooled) connection string used for schema migrations. |
| `PG_SSL_MODE` | Recommended (`require`) | TLS mode for PostgreSQL connections. |
| `PG_POOL_MAX` | Optional (default `10`) | Maximum pooled connections per instance. |
| `SESSION_SECRET` | Yes (>= 32 chars) | HMAC signing & AES-256-GCM encryption key for sessions and MFA secrets. Generate with `openssl rand -hex 32`. |
| `SESSION_KEY_VERSION` | Yes (`v1`) | Current encryption key version tag. |
| `SESSION_PREVIOUS_SECRETS` | During rotation | Comma-separated previous keys (supports `v1:<secret>`) so existing MFA secrets stay decryptable during key rotation. |
| `BACKUP_ENCRYPTION_KEY` | Yes (>= 32 chars) | AES-256-GCM key for encrypted tenant backups. |
| `FRONTEND_URL` | Yes | Exact allowed frontend origin(s) for CORS (comma-separated, no trailing slash). |
| `GEMINI_API_KEY` | For AI features | Server-side key for `/api/assistant/ask` and `/api/assistant/tts`. |
| `AI_RATE_LIMIT_USER_PER_MIN` | Optional (`12`) | Per-user AI request quota per minute. |
| `AI_RATE_LIMIT_ORG_PER_MIN` | Optional (`60`) | Per-organisation AI request quota per minute. |
| `AI_COOLDOWN_SECONDS` | Optional (`30`) | Cooldown window returned after hitting AI limits. |
| `ACTIVATION_TOKEN_TTL_HOURS` | Optional (`24`) | Expiry window for single-use account activation tokens. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_EMAIL` | For recovery emails | Server-side mail relay (use rotated App Password). |
| `FAST2SMS_API_KEY` | For recovery SMS | Server-side SMS relay (use rotated key). |
| `REDIS_URL` | Recommended | Distributed rate limiting across multiple server instances. |

## 2. Step-by-Step Supabase PostgreSQL Setup
1. Create a new project in [Supabase](https://supabase.com) and select the region closest to your users.
2. Under **Project Settings → Database**, copy:
   - **Transaction Pooler URI** → set as `DATABASE_URL`
   - **Direct Connection URI** → set as `DIRECT_DATABASE_URL`
3. Enable **Point-in-Time Recovery (PITR)** / WAL archiving under Database Backups (available on Supabase Pro+).
4. Validate migration files locally first (safe, no writes):
   ```bash
   npx tsx scripts/migrate-json-to-postgres.ts --dry-run
   ```
5. Run the SQL migrations (`001` through `010`) and import existing records inside a transaction:
   ```bash
   npx tsx scripts/migrate-json-to-postgres.ts
   ```
6. Confirm applied migrations inside Supabase SQL Editor:
   ```sql
   SELECT filename, applied_at FROM public.erp_schema_migrations ORDER BY filename;
   ```

## 3. Rollback & Recovery Procedure
- Each migration SQL file executes inside its own `BEGIN ... COMMIT` transaction; if any file fails, PostgreSQL rolls it back automatically without partial writes.
- The JSON-to-PostgreSQL data import also executes inside one `BEGIN ... COMMIT` transaction; if any row fails, zero partial rows are committed.
- Before running migrations against an existing database, take a Supabase manual backup or note your current PITR timestamp so you can restore cleanly.
- Your source file (`server/data/erp-store.json`) is read-only during migration and is never deleted or modified by the script.

## 4. Production Deployment Checklist
- [ ] Generate and store strong `SESSION_SECRET` and `BACKUP_ENCRYPTION_KEY` (>= 32 chars each). Keep previous `SESSION_SECRET` in `SESSION_PREVIOUS_SECRETS` if rotating an environment that already has enrolled MFA.
- [ ] Rotate previously shared `FAST2SMS_API_KEY` and `SMTP_PASS`.
- [ ] Set `APP_ENV=production`, `DATABASE_URL`, `DIRECT_DATABASE_URL`, `FRONTEND_URL`, and `GEMINI_API_KEY` in the production secrets manager.
- [ ] Run `npm i --package-lock-only && npm audit --omit=dev --audit-level=high` in CI and resolve any high/critical advisories.
- [ ] Run `npm run build` (must succeed so `dist/index.html` and `dist-server/server.js` exist).
- [ ] Run `npx tsx scripts/migrate-json-to-postgres.ts` against the live Supabase database and verify row counts.
- [ ] Verify `/api/health` returns `postgres: "CONNECTED"` after starting `npm start`.
- [ ] Verify unauthenticated calls to `/api/assistant/ask` and `/api/assistant/tts` return `401`.
- [ ] Verify staff activation works via one-time token and default password `"123"` is rejected.
