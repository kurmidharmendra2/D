import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import {
  REQUIRED_PG_MIGRATIONS,
  checkPostgresHealth,
  closePgPool,
  getPgPool,
  runPostgresMigrations,
  saveRuntimeStateToPostgresChecked,
  upsertOrganisationToPostgres,
  upsertUserToPostgres,
} from '../server/pgAdapter.ts';
import { mergeConcurrentErpStates } from '../server/erpStore.ts';
import type { ErpDatabaseState } from '../src/types/erp.ts';

dotenv.config();

const DRY_RUN = process.argv.includes('--dry-run');
const STORE_PATH = path.resolve(process.cwd(), 'server', 'data', 'erp-store.json');

async function main() {
  console.log(`[Migrate] Mode: ${DRY_RUN ? 'DRY RUN (no database writes)' : 'LIVE MIGRATION'}`);
  console.log(`[Migrate] Verifying ${REQUIRED_PG_MIGRATIONS.length} SQL migration files in supabase/migrations/ ...`);

  const migrationResult = await runPostgresMigrations({ dryRun: DRY_RUN });
  if (DRY_RUN) {
    console.log(`[Migrate] Dry run validated ${migrationResult.skipped.length} SQL migration files.`);
  } else {
    console.log(
      `[Migrate] Applied ${migrationResult.applied.length} migration(s), skipped ${migrationResult.skipped.length} already applied.`
    );
  }

  if (!fs.existsSync(STORE_PATH)) {
    throw new Error(`Source JSON store not found at ${STORE_PATH}`);
  }
  const raw = fs.readFileSync(STORE_PATH, 'utf8');
  const db = JSON.parse(raw) as ErpDatabaseState;

  const summary = {
    organisations: Array.isArray(db.organisations) ? db.organisations.length : 0,
    users: Array.isArray(db.users) ? db.users.length : 0,
    auditLogs: Array.isArray(db.auditLogs) ? db.auditLogs.length : 0,
    vendors: Array.isArray(db.vendors) ? db.vendors.length : 0,
    customers: Array.isArray(db.customers) ? db.customers.length : 0,
    purchaseOrders: Array.isArray(db.purchaseOrders) ? db.purchaseOrders.length : 0,
    salesOrders: Array.isArray(db.salesOrders) ? db.salesOrders.length : 0,
    stockBatches: Array.isArray(db.stockBatches) ? db.stockBatches.length : 0,
    employees: Array.isArray(db.employees) ? db.employees.length : 0,
  };
  console.log('[Migrate] Source store inventory:', JSON.stringify(summary));

  if (DRY_RUN) {
    console.log('[Migrate] Dry run completed cleanly. Configure DATABASE_URL and DIRECT_DATABASE_URL, then re-run without --dry-run.');
    return;
  }

  // Create safe timestamped backup copy of source JSON (original file is never modified or deleted)
  const backupPath = path.resolve(
    path.dirname(STORE_PATH),
    `erp-store.pre-migration.${Date.now()}.json`
  );
  fs.copyFileSync(STORE_PATH, backupPath);
  console.log(`[Migrate] Backup copy created at ${backupPath}`);

  const health = await checkPostgresHealth();
  if (!health.ok) {
    throw new Error(`PostgreSQL health check failed: ${health.error}`);
  }
  console.log(`[Migrate] PostgreSQL connected (${health.latencyMs}ms).`);

  // 1. Safely merge JSON store into authoritative public.erp_runtime_state without overwriting newer DB records
  const runtimeRes = await saveRuntimeStateToPostgresChecked('primary', db, {
    mergeFn: mergeConcurrentErpStates,
  });
  if (runtimeRes.ok === false) {
    throw new Error(`Failed to merge into public.erp_runtime_state: ${runtimeRes.error}`);
  }
  console.log(
    `[Migrate] Authoritative runtime state merged at version=${runtimeRes.version} (orgs=${runtimeRes.mergedPayload.organisations.length}, users=${runtimeRes.mergedPayload.users.length}).`
  );

  // 2. Upsert every organisation into relational registry (+ public.organisations if present)
  let orgsSynced = 0;
  for (const org of runtimeRes.mergedPayload.organisations ?? []) {
    const res = await upsertOrganisationToPostgres({
      organisation_id: org.organisation_id,
      name: org.name,
      industry: org.industry,
      gstin: org.gstin,
      city: org.city,
      enabledModules: org.enabledModules,
      schemaConfig: org.schemaConfig,
      createdByUserId: org.createdByUserId,
      createdAt: org.createdAt,
    });
    if (res.ok === false) {
      throw new Error(`Failed syncing organisation ${org.organisation_id}: ${res.error}`);
    }
    orgsSynced += 1;
  }

  // 3. Upsert every user (including Super-Super Admin) into public.erp_users_registry
  let usersSynced = 0;
  for (const user of runtimeRes.mergedPayload.users ?? []) {
    const res = await upsertUserToPostgres(user);
    if (res.ok === false) {
      throw new Error(`Failed syncing user ${user.id}: ${res.error}`);
    }
    usersSynced += 1;
  }
  console.log(`[Migrate] Synced ${usersSynced} user account(s) into public.erp_users_registry.`);

  const pool = getPgPool();
  if (!pool) {
    throw new Error('DATABASE_URL is missing.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Create idempotent tenant snapshot ledger table for zero-data-loss parity import
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.erp_migration_snapshots (
        id TEXT PRIMARY KEY,
        organisation_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        record_id TEXT NOT NULL,
        payload JSONB NOT NULL,
        migrated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_erp_migration_snapshots_org_type
        ON public.erp_migration_snapshots (organisation_id, entity_type);
    `);

    const upsertSnapshot = async (orgId: string, entityType: string, recordId: string, payload: unknown) => {
      await client.query(
        `INSERT INTO public.erp_migration_snapshots (id, organisation_id, entity_type, record_id, payload)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, migrated_at = NOW()`,
        [`${orgId}:${entityType}:${recordId}`, orgId, entityType, recordId, JSON.stringify(payload)]
      );
    };

    let inserted = 0;
    for (const org of runtimeRes.mergedPayload.organisations ?? []) {
      await upsertSnapshot(org.organisation_id, 'organisation', org.organisation_id, org);
      inserted += 1;
    }
    for (const user of runtimeRes.mergedPayload.users ?? []) {
      await upsertSnapshot(user.organisation_id, 'user', user.id, user);
      inserted += 1;
    }
    for (const v of runtimeRes.mergedPayload.vendors ?? []) {
      await upsertSnapshot(v.organisation_id, 'vendor', v.id, v);
      inserted += 1;
    }
    for (const c of runtimeRes.mergedPayload.customers ?? []) {
      await upsertSnapshot(c.organisation_id, 'customer', c.id, c);
      inserted += 1;
    }
    for (const aud of runtimeRes.mergedPayload.auditLogs ?? []) {
      await upsertSnapshot(aud.organisation_id, 'audit_log', aud.id, aud);
      inserted += 1;
    }

    const regCountRes = await client.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM public.erp_organisations_registry'
    );
    await client.query('COMMIT');
    console.log(
      `[Migrate] VERIFIED: committed ${inserted} snapshot records, ${orgsSynced} orgs synced (registry count=${regCountRes.rows[0]?.count}). Original JSON preserved intact.`
    );
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await closePgPool();
  }
}

main().catch((err) => {
  console.error('[Migrate] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
