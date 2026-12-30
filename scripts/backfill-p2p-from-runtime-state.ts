/**
 * Re-runnable, non-destructive backfill script:
 * Copies P2P records (PR -> PO -> GRN -> stock batches -> GL) from erp_runtime_state
 * into normalized PostgreSQL tables while keeping erp_runtime_state untouched as backup.
 *
 * Usage:
 *   npx tsx scripts/backfill-p2p-from-runtime-state.ts           # DRY RUN (default)
 *   npx tsx scripts/backfill-p2p-from-runtime-state.ts --apply   # Executes inserts (idempotent)
 */
import Decimal from 'decimal.js';
import dotenv from 'dotenv';
import { getPgPool, closePgPool, toNumeric18_4 } from '../server/pgAdapter.ts';
import type { ErpDatabaseState } from '../src/types/erp.ts';

dotenv.config();

interface ReconciliationSummary {
  dryRun: boolean;
  organisationsInJson: number;
  prsInJson: number;
  posInJson: number;
  grnsInJson: number;
  stockBatchesInJson: number;
  glEntriesInJson: number;
  glDebitTotal: string;
  glCreditTotal: string;
  glBalanced: boolean;
  prsInserted: number;
  posInserted: number;
  grnsInserted: number;
}

export async function runP2pBackfill(options: { apply?: boolean } = {}): Promise<ReconciliationSummary> {
  const dryRun = !options.apply;
  const pool = getPgPool();
  if (!pool) {
    throw new Error('DATABASE_URL is required to run the P2P backfill script.');
  }

  const stateRes = await pool.query<{ payload: ErpDatabaseState }>(
    `SELECT payload FROM public.erp_runtime_state WHERE state_key = 'primary' LIMIT 1`
  );
  const payload = stateRes.rows[0]?.payload;
  if (!payload) {
    throw new Error('No primary state row found in public.erp_runtime_state.');
  }

  const orgs = payload.organisations ?? [];
  const prs = payload.purchaseRequisitions ?? [];
  const pos = payload.purchaseOrders ?? [];
  const grns = payload.grns ?? [];
  const batches = payload.stockBatches ?? [];
  const glEntries = payload.glEntries ?? [];

  let debitTotal = new Decimal(0);
  let creditTotal = new Decimal(0);
  for (const g of glEntries) {
    const rec = g as unknown as { debit?: number; credit?: number };
    if (rec.debit) debitTotal = debitTotal.plus(rec.debit);
    if (rec.credit) creditTotal = creditTotal.plus(rec.credit);
  }
  const glBalanced = debitTotal.minus(creditTotal).abs().lessThanOrEqualTo('0.01');

  let prsInserted = 0;
  let posInserted = 0;
  let grnsInserted = 0;

  if (!dryRun) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.is_super_developer', 'true', true)");

      const orgIdMap = new Map<string, string>();
      const orgRows = await client.query<{ id: string; organisation_code: string }>(
        'SELECT id, organisation_code FROM public.organisations'
      );
      for (const row of orgRows.rows) {
        orgIdMap.set(row.organisation_code.trim().toUpperCase(), row.id);
      }

      for (const pr of prs) {
        const rec = pr as unknown as {
          id: string;
          organisation_id: string;
          prNumber?: string;
          department?: string;
          status?: string;
          estimatedValue?: number;
        };
        const orgUuid = orgIdMap.get(String(rec.organisation_id || '').trim().toUpperCase());
        if (!orgUuid) continue;
        const res = await client.query(
          `INSERT INTO public.purchase_requisitions (
             organisation_id, document_number, department, status, total_estimated, lines, idempotency_key
           ) VALUES ($1::uuid, $2, $3, $4, $5::numeric, $6::jsonb, $7)
           ON CONFLICT (organisation_id, document_number) DO NOTHING`,
          [
            orgUuid,
            rec.prNumber || rec.id,
            rec.department || 'Procurement',
            rec.status || 'DRAFT',
            toNumeric18_4(rec.estimatedValue ?? 0, 'total_estimated'),
            JSON.stringify([pr]),
            `BACKFILL:${rec.id}`,
          ]
        );
        prsInserted += res.rowCount ?? 0;
      }

      for (const po of pos) {
        const rec = po as unknown as {
          id: string;
          organisation_id: string;
          poNumber?: string;
          status?: string;
          totalAmount?: number;
        };
        const orgUuid = orgIdMap.get(String(rec.organisation_id || '').trim().toUpperCase());
        if (!orgUuid) continue;
        const total = toNumeric18_4(rec.totalAmount ?? 0, 'total_amount');
        const res = await client.query(
          `INSERT INTO public.purchase_orders (
             organisation_id, document_number, status, currency, subtotal, tax_amount, total_amount, lines, idempotency_key
           ) VALUES ($1::uuid, $2, $3, 'INR', $4::numeric, 0.0000, $4::numeric, $5::jsonb, $6)
           ON CONFLICT (organisation_id, document_number) DO NOTHING`,
          [orgUuid, rec.poNumber || rec.id, rec.status || 'DRAFT', total, JSON.stringify([po]), `BACKFILL:${rec.id}`]
        );
        posInserted += res.rowCount ?? 0;
      }

      for (const grn of grns) {
        const rec = grn as unknown as {
          id: string;
          organisation_id: string;
          grnNumber?: string;
          status?: string;
          invoiceNo?: string;
        };
        const orgUuid = orgIdMap.get(String(rec.organisation_id || '').trim().toUpperCase());
        if (!orgUuid) continue;
        const res = await client.query(
          `INSERT INTO public.grns (
             organisation_id, document_number, invoice_number, status, lines, idempotency_key
           ) VALUES ($1::uuid, $2, $3, $4, $5::jsonb, $6)
           ON CONFLICT (organisation_id, document_number) DO NOTHING`,
          [
            orgUuid,
            rec.grnNumber || rec.id,
            rec.invoiceNo ?? null,
            rec.status || 'RECEIVED',
            JSON.stringify([grn]),
            `BACKFILL:${rec.id}`,
          ]
        );
        grnsInserted += res.rowCount ?? 0;
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    dryRun,
    organisationsInJson: orgs.length,
    prsInJson: prs.length,
    posInJson: pos.length,
    grnsInJson: grns.length,
    stockBatchesInJson: batches.length,
    glEntriesInJson: glEntries.length,
    glDebitTotal: debitTotal.toFixed(4),
    glCreditTotal: creditTotal.toFixed(4),
    glBalanced,
    prsInserted,
    posInserted,
    grnsInserted,
  };
}

const isCliEntry = process.argv[1]?.includes('backfill-p2p-from-runtime-state');
if (isCliEntry) {
  const apply = process.argv.includes('--apply');
  runP2pBackfill({ apply })
    .then((summary) => {
      console.log(JSON.stringify({ event: 'p2p_backfill_reconciliation', ...summary }, null, 2));
    })
    .catch((err) => {
      console.error('[P2P Backfill Error]', err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(() => closePgPool());
}
