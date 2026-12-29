import { getPgPool, isPostgresQueryVerified } from './pgAdapter.ts';

const ALLOWED_EMAIL_TABLES = new Set([
  'email_mailbox_accounts',
  'email_sender_identities',
  'email_threads',
  'email_messages',
  'email_drafts',
  'email_attachments',
  'email_templates',
  'email_signatures',
  'email_contacts',
  'email_scheduled_jobs',
  'email_notification_rules',
  'email_sync_checkpoints',
  'email_audit_events',
]);

/**
 * Strictly parameterized best-effort relational mirror into public.email_* tables
 * created by supabase/migrations/014_enterprise_email_platform.sql.
 * Authoritative runtime persistence also commits atomically via saveErpStore().
 */
export async function mirrorEmailRowToPostgres(
  table: string,
  row: Record<string, unknown>,
  conflictColumn?: string
): Promise<boolean> {
  if (!ALLOWED_EMAIL_TABLES.has(table)) return false;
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
    console.warn(`[EnterpriseEmail PG Mirror] table=${table} code=${code}`);
    return false;
  }
}
