# Dharmendra.ai Studio — Vercel Deployment Audit & Deployment Guide

## A. Exact Root Causes of Vercel Deployment Failure
1. **No Vercel configuration (`vercel.json`) or Serverless Function entry point (`api/`):** The repository only contained `netlify.toml` and `render.yaml`. Vercel had no serverless route for `/api/*` and no SPA rewrite fallback for client routes.
2. **Permanent `app.listen()` runtime:** `server.ts` unconditionally started a long-lived Express server with Vite dev middleware, which cannot run as the Vercel production runtime.
3. **Read-only filesystem (`EROFS`) crashes:** `server/erpStore.ts`, `server/envConfig.ts`, `server/backupService.ts`, and `server/erpRoutes.ts` wrote directly under `process.cwd()/server/data`, which is read-only inside Vercel Functions (`/var/task`).
4. **TypeScript `.ts` extension imports in ESM mode:** `tsconfig.json` uses `"allowImportingTsExtensions": true` with `"type": "module"`, which breaks raw `@vercel/node` compilation if serverless files import local `.ts` files directly.
5. **Serverless connection pooling:** Default `PG_POOL_MAX=10` per lambda can exhaust Supabase PostgreSQL connection limits under concurrency.

## B. Files Changed & Reasons
- **`server/app.ts` (new):** Shared Express app factory containing all existing API routes, CORS allowlist, rate limiters, security headers, auth, RBAC, and health checks — with no `app.listen()` and no Vite middleware.
- **`server/vercelEntry.ts` (new):** Vercel Serverless handler that initializes once per cold start, refreshes state from Supabase PostgreSQL if stale, dispatches Express `(req, res)`, and flushes pending database writes before returning.
- **`api/index.js` (new):** Zero-config ESM Vercel Function wrapper importing the pre-bundled `dist-server/api-app.js` (avoids raw `.ts` extension import failures).
- **`vercel.json` (new):** Configures Vite `dist/` output, `npm run build`, `api/index.js` with `includeFiles: "dist-server/api-app.js"` and `maxDuration: 30`, `/api/(.*)` routing, and SPA fallback rewrite.
- **`server.ts` (updated):** Refactored into a thin local dev / Cloud Run / Render runner reusing `createExpressApp()` from `server/app.ts`.
- **`package.json` (updated):** Added `build:vercel` (`esbuild` bundling `server/vercelEntry.ts` → `dist-server/api-app.js`) and wired it into `npm run build`.
- **`server/envConfig.ts` (updated):** Added shared `resolveWritableDataDir()` helper returning `/tmp/dharmendra-erp-data` when `VERCEL=1` (overridable via `ERP_DATA_DIR`).
- **`server/pgAdapter.ts` (updated):** Defaults `PG_POOL_MAX` to `2` with `allowExitOnIdle: true` on Vercel; added RLS-locked `public.erp_runtime_state` load/save helpers (`loadRuntimeStateFromPostgres`, `saveRuntimeStateToPostgres`).
- **`server/erpStore.ts` (updated):** Uses `resolveWritableDataDir()`, skips read-only filesystem write failures gracefully, hydrates from Supabase PostgreSQL when `DATABASE_URL` is configured, and exports `flushPendingPostgresWrites()` / `refreshStoreFromPostgresIfStale()`.
- **`server/backupService.ts` & `server/erpRoutes.ts` (updated):** Replaced static `server/data/backups` and `server/data/attachments` paths with `resolveWritableDataDir()`.
- **`supabase/migrations/011_vercel_runtime_state.sql` (new):** Additive, non-destructive migration creating `public.erp_runtime_state` with RLS enabled and zero public policies.

## C. Exact Vercel Environment Variables
Add these under **Vercel Project → Settings → Environment Variables** (never commit secrets to GitHub):

| Variable | Value / Source | Required |
| :--- | :--- | :--- |
| `APP_ENV` | `production` | Yes |
| `NODE_ENV` | `production` | Yes |
| `STRICT_PRODUCTION_SECRETS` | `true` (once all keys below are set) | Recommended |
| `DATABASE_URL` | Supabase **Transaction pooler** (`postgresql://postgres.wchqyqqheljdlumzhetb:[YOUR-PASSWORD]@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true`) or **Session pooler** (`:5432`, IPv4 compatible) | Yes |
| `DIRECT_DATABASE_URL` | Supabase **Session pooler** (`aws-1-eu-west-1.pooler.supabase.com:5432`) for IPv4 migrations, or Direct URI (`db.wchqyqqheljdlumzhetb.supabase.co:5432`) if IPv4 add-on is enabled | Recommended |
| `PG_SSL_MODE` | `require` | Yes |
| `PG_POOL_MAX` | `2` | Recommended |
| `SESSION_SECRET` | Random >= 32 chars (`openssl rand -hex 32`) — **keep identical to your existing MFA key, or put old key in `SESSION_PREVIOUS_SECRETS`** | Yes |
| `SESSION_KEY_VERSION` | `v1` | Yes |
| `SESSION_PREVIOUS_SECRETS` | Optional previous key(s) during rotation | During rotation |
| `BACKUP_ENCRYPTION_KEY` | Random >= 32 chars (`openssl rand -hex 32`) | Yes |
| `FRONTEND_URL` | Your exact Vercel domain, e.g. `https://your-app.vercel.app` (comma-separated if custom domain added) | Yes |
| `SUPABASE_URL` | `https://wchqyqqheljdlumzhetb.supabase.co` *(replaces earlier `pjtslamujnqhpxfrtkrn` if you switched projects)* | Optional |
| `SUPABASE_PUBLISHABLE_KEY` | Your project's publishable key (`sb_publishable_...`) | Optional |
| `SUPABASE_JWKS_URL` | `https://wchqyqqheljdlumzhetb.supabase.co/auth/v1/.well-known/jwks.json` | Optional |
| `SMTP_HOST` | `smtp.gmail.com` | For Gmail OTP/recovery |
| `SMTP_PORT` | `587` | For Gmail OTP/recovery |
| `SMTP_SECURE` | `false` | For Gmail OTP/recovery |
| `SMTP_USER` | Your Gmail address | For Gmail OTP/recovery |
| `SMTP_PASS` | **Rotated** Gmail App Password | For Gmail OTP/recovery |
| `SMTP_FROM_NAME` | `Dharmendra.ai Studio` | For Gmail OTP/recovery |
| `SMTP_FROM_EMAIL` | Your Gmail sender address | For Gmail OTP/recovery |
| `FAST2SMS_API_KEY` | **Rotated** Fast2SMS API key | For SMS OTP/recovery |
| `GEMINI_API_KEY` | Server-side Gemini API key (never prefixed `VITE_`) | For AI Assistant |
| `TRUST_PROXY_HOPS` | `1` | Recommended |

## D. Step-by-Step GitHub & Vercel Deployment Instructions
1. Apply migration `supabase/migrations/011_vercel_runtime_state.sql` (and `001`–`010` if not yet applied) to your Supabase project using the Supabase SQL Editor or `npx supabase db push`.
2. Add all required Environment Variables above in Vercel **Project → Settings → Environment Variables** for **Production** (and Preview if desired).
3. Push the updated code to your connected GitHub branch.
4. Confirm Vercel Build & Development Settings:
   - Framework Preset: **Vite**
   - Build Command: `npm run build`
   - Output Directory: `dist`
5. Trigger a Vercel deployment and inspect the build logs (confirm `dist/`, `dist-server/server.js`, and `dist-server/api-app.js` build cleanly).
6. Verify after deployment:
   - `GET https://<your-domain>/api/health?checkDb=1` returns `"ok": true`, `"runtime": "vercel-serverless"`, and `"postgres": "CONNECTED"`.
   - `POST https://<your-domain>/api/assistant/ask` without auth returns `401`.
   - Login, RBAC, MFA, and data persistence survive a cold reload.

## E. Known Limitations & Unresolved Items
- **Live Vercel deployment not executed from this workspace:** Changes are verified locally via full builds, TypeScript checks, serverless handler smoke test (`VERCEL=1`), and security/regression test suites. Final live verification requires pushing to GitHub and deploying on Vercel with your live environment variables.
- **Vercel request body limit:** Vercel Serverless Functions cap incoming request bodies at **4.5 MB** on Hobby/Pro tiers (attachments/AI uploads larger than ~3 MB base64-encoded should migrate to Supabase Storage direct signed uploads later).
- **Local file backups & attachments:** `/tmp` on Vercel is ephemeral across cold starts. Durable ERP records persist in Supabase PostgreSQL (`public.erp_runtime_state`), while binary file uploads/encrypted backup archives should be routed to **Supabase Storage** for long-term retention across instances.
- **No `package-lock.json`:** Root contains `bun.lock` only; running `npm install --package-lock-only` and committing `package-lock.json` before CI enables deterministic `npm ci` and `npm audit`.
- **Credential rotation:** Rotate any previously shared Fast2SMS API key and Gmail App Password before adding them to Vercel.
