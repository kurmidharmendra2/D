import { getPgPool, isPostgresQueryVerified } from './pgAdapter.ts';

/**
 * Best-effort parameterized relational mirror into public.viva_* tables created by
 * supabase/migrations/013_viva_proe_laboratory.sql.
 * Note: The authoritative ERP state save (saveErpStore) persists atomically to
 * public.erp_runtime_state in PostgreSQL. If migration 013 has already been applied,
 * every record is ALSO written into its normalized relational viva_* table using
 * strictly parameterized queries.
 */
const ALLOWED_TABLES = new Set([
  'viva_analyzers',
  'viva_assay_master',
  'viva_sample_registration',
  'viva_specimen_tracking',
  'viva_test_requests',
  'viva_reagent_lots',
  'viva_reagent_consumption',
  'viva_calibrations',
  'viva_qc_runs',
  'viva_processing_queue',
  'viva_instrument_messages',
  'viva_test_results',
  'viva_result_reviews',
  'viva_reports',
  'viva_maintenance_logs',
  'viva_audit_events',
]);

export async function mirrorVivaRowToPostgres(
  table: string,
  row: Record<string, unknown>,
  conflictColumn?: string
): Promise<boolean> {
  if (!ALLOWED_TABLES.has(table)) return false;
  if (!isPostgresQueryVerified()) return false;
  const pool = getPgPool();
  if (!pool) return false;

  const cols = Object.keys(row).filter((k) => /^[a-z0-9_]+$/.test(k));
  if (cols.length === 0) return false;

  const values = cols.map((k) => {
    const v = row[k];
    if (v === '') return null;
    if (v !== null && typeof v === 'object') return JSON.stringify(v);
    return v;
  });
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
  const colList = cols.map((c) => `"${c}"`).join(', ');

  let sql = `INSERT INTO public."${table}" (${colList}) VALUES (${placeholders})`;
  if (conflictColumn && /^[a-z0-9_]+$/.test(conflictColumn) && cols.includes(conflictColumn)) {
    const updates = cols
      .filter((c) => c !== conflictColumn)
      .map((c) => `"${c}" = EXCLUDED."${c}"`)
      .join(', ');
    sql += updates ? ` ON CONFLICT ("${conflictColumn}") DO UPDATE SET ${updates}` : ' ON CONFLICT DO NOTHING';
  }

  try {
    await pool.query(sql, values);
    return true;
  } catch (err) {
    // Do not break runtime persistence if migration 013 has not yet been applied on target DB
    const code = (err as { code?: string })?.code || 'ERR';
    console.warn(`[VivaProE PG Mirror] table=${table} code=${code}`);
    return false;
  }
}
