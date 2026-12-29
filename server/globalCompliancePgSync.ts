import { getPgPool, isPostgresQueryVerified } from './pgAdapter.ts';

const ALLOWED_GRC_TABLES = new Set([
  'grc_org_profiles',
  'grc_control_assessments',
  'grc_evidence_items',
  'grc_validation_records',
  'grc_privacy_assets',
  'grc_privacy_requests',
  'grc_privacy_breaches',
  'grc_audit_plans',
  'grc_audit_findings',
  'grc_regulatory_changes',
  'grc_third_party_assessments',
  'grc_ot_assets',
  'grc_test_evidence',
]);

/**
 * Strictly parameterized best-effort mirror to public.grc_* tables created by
 * supabase/migrations/015_global_regulatory_compliance.sql.
 */
export async function mirrorGrcRowToPostgres(
  table: string,
  row: Record<string, unknown>,
  conflictColumn?: string
): Promise<boolean> {
  if (!ALLOWED_GRC_TABLES.has(table)) return false;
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
    sql += updates
      ? ` ON CONFLICT ("${conflictColumn}") DO UPDATE SET ${updates}`
      : ' ON CONFLICT DO NOTHING';
  }

  try {
    await pool.query(sql, values);
    return true;
  } catch (err) {
    const code = (err as { code?: string })?.code || 'ERR';
    console.warn(`[GlobalCompliance PG Mirror] table=${table} code=${code}`);
    return false;
  }
}
