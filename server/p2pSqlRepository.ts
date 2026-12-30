import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import {
  executeWithTenantPool,
  toNumeric18_4,
  type PgQueryClientLike,
} from './pgAdapter.ts';

export interface SqlTenantActor {
  organisationId: string;
  userId: string;
  userRole: string;
  isSuperDeveloper?: boolean;
  ipOrDeviceInfo?: string;
}

export interface PaginationParams {
  limit?: number;
  offset?: number;
}

function clampPagination(params?: PaginationParams): { limit: number; offset: number } {
  const limit = Math.max(1, Math.min(100, Math.floor(params?.limit ?? 25)));
  const offset = Math.max(0, Math.floor(params?.offset ?? 0));
  return { limit, offset };
}

/**
 * Computes an append-only, hash-chained audit entry serialized per tenant using
 * pg_advisory_xact_lock so concurrent transactions never fork the hash chain.
 */
async function appendChainedAuditInTx(
  tx: PgQueryClientLike,
  actor: SqlTenantActor,
  entry: {
    moduleName: string;
    recordId: string;
    actionType:
      | 'CREATE'
      | 'UPDATE'
      | 'APPROVE'
      | 'REJECT'
      | 'CONFIGURATION_CHANGE';
    oldValue?: unknown;
    newValue?: unknown;
    reason?: string;
  }
): Promise<{ chainSeq: number; entryHash: string }> {
  // Transaction-scoped advisory lock scoped to this tenant prevents hash-chain forks
  await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`audit_chain:${actor.organisationId}`]);

  const prevRes = await tx.query(
    `SELECT chain_seq, entry_hash
     FROM public.audit_logs
     WHERE organisation_id = $1::uuid
     ORDER BY chain_seq DESC NULLS LAST, server_timestamp DESC
     LIMIT 1`,
    [actor.organisationId]
  );
  const prevRow = prevRes.rows[0] as { chain_seq?: string | number | null; entry_hash?: string | null } | undefined;
  const prevSeq = prevRow?.chain_seq ? Number(prevRow.chain_seq) : 0;
  const nextSeq = prevSeq + 1;
  const prevHash = prevRow?.entry_hash || 'GENESIS';

  const payloadForHash = JSON.stringify({
    organisationId: actor.organisationId,
    chainSeq: nextSeq,
    prevHash,
    actorUserId: actor.userId,
    moduleName: entry.moduleName,
    recordId: entry.recordId,
    actionType: entry.actionType,
    oldValue: entry.oldValue ?? null,
    newValue: entry.newValue ?? null,
    reason: entry.reason ?? null,
  });
  const entryHash = crypto.createHash('sha256').update(payloadForHash).digest('hex');

  await tx.query(
    `INSERT INTO public.audit_logs (
       organisation_id, actor_user_id, actor_role, module_name, record_id,
       action_type, old_value, new_value, reason_for_change, ip_or_device_info,
       prev_hash, entry_hash, chain_seq
     ) VALUES (
       $1::uuid, $2, $3, $4, $5,
       $6, $7::jsonb, $8::jsonb, $9, $10,
       $11, $12, $13
     )`,
    [
      actor.organisationId,
      actor.userId,
      actor.userRole,
      entry.moduleName,
      entry.recordId,
      entry.actionType,
      JSON.stringify(entry.oldValue ?? null),
      JSON.stringify(entry.newValue ?? null),
      entry.reason ?? null,
      actor.ipOrDeviceInfo ?? null,
      prevHash,
      entryHash,
      nextSeq,
    ]
  );

  return { chainSeq: nextSeq, entryHash };
}

/**
 * Generates an atomic, gap-free tenant document number inside the active transaction
 * using INSERT ... ON CONFLICT DO UPDATE row locking.
 */
async function nextTenantDocNumberInTx(
  tx: PgQueryClientLike,
  organisationId: string,
  docType: string,
  prefix: string
): Promise<string> {
  const res = await tx.query(
    `INSERT INTO public.tenant_number_sequences (organisation_id, document_type, prefix, next_number)
     VALUES ($1::uuid, $2, $3, 2)
     ON CONFLICT (organisation_id, document_type)
     DO UPDATE SET next_number = public.tenant_number_sequences.next_number + 1
     RETURNING next_number - 1 AS allocated`,
    [organisationId, docType, prefix]
  );
  const row = res.rows[0] as { allocated?: number | string } | undefined;
  const num = Number(row?.allocated ?? 1);
  return `${prefix}-${String(num).padStart(6, '0')}`;
}

export async function createPurchaseRequisitionSql(
  actor: SqlTenantActor,
  input: {
    department: string;
    totalEstimated: number | string;
    lines: unknown[];
    idempotencyKey: string;
    reason?: string;
  }
): Promise<{ id: string; documentNumber: string; replayed: boolean }> {
  if (!input.idempotencyKey.trim()) {
    throw new Error('idempotencyKey is required for Purchase Requisition creation.');
  }
  const totalEst = toNumeric18_4(input.totalEstimated, 'totalEstimated');

  return executeWithTenantPool(
    {
      organisationId: actor.organisationId,
      userId: actor.userId,
      isSuperDeveloper: Boolean(actor.isSuperDeveloper),
    },
    async (tx) => {
      const existing = await tx.query(
        `SELECT id, document_number FROM public.purchase_requisitions
         WHERE organisation_id = $1::uuid AND idempotency_key = $2 LIMIT 1`,
        [actor.organisationId, input.idempotencyKey]
      );
      if (existing.rows[0]) {
        const row = existing.rows[0] as { id: string; document_number: string };
        return { id: row.id, documentNumber: row.document_number, replayed: true };
      }

      const documentNumber = await nextTenantDocNumberInTx(tx, actor.organisationId, 'PR', 'PR');
      const inserted = await tx.query(
        `INSERT INTO public.purchase_requisitions (
           organisation_id, document_number, department, status,
           total_estimated, lines, version, idempotency_key
         ) VALUES ($1::uuid, $2, $3, 'DRAFT', $4::numeric, $5::jsonb, 1, $6)
         RETURNING id, document_number`,
        [
          actor.organisationId,
          documentNumber,
          input.department,
          totalEst,
          JSON.stringify(input.lines ?? []),
          input.idempotencyKey,
        ]
      );
      const created = inserted.rows[0] as { id: string; document_number: string };

      await appendChainedAuditInTx(tx, actor, {
        moduleName: 'MM/PR',
        recordId: created.document_number,
        actionType: 'CREATE',
        newValue: { id: created.id, department: input.department, totalEstimated: totalEst },
        reason: input.reason,
      });

      return { id: created.id, documentNumber: created.document_number, replayed: false };
    }
  );
}

export async function createPurchaseOrderSql(
  actor: SqlTenantActor,
  input: {
    prId?: string;
    vendorId?: string;
    currency?: string;
    subtotal: number | string;
    taxAmount: number | string;
    lines: unknown[];
    idempotencyKey: string;
    reason?: string;
  }
): Promise<{ id: string; documentNumber: string; totalAmount: string; replayed: boolean }> {
  if (!input.idempotencyKey.trim()) {
    throw new Error('idempotencyKey is required for Purchase Order creation.');
  }
  const subDec = new Decimal(toNumeric18_4(input.subtotal, 'subtotal'));
  const taxDec = new Decimal(toNumeric18_4(input.taxAmount, 'taxAmount'));
  const totalAmount = toNumeric18_4(subDec.plus(taxDec).toString(), 'totalAmount');

  return executeWithTenantPool(
    {
      organisationId: actor.organisationId,
      userId: actor.userId,
      isSuperDeveloper: Boolean(actor.isSuperDeveloper),
    },
    async (tx) => {
      const existing = await tx.query(
        `SELECT id, document_number, total_amount FROM public.purchase_orders
         WHERE organisation_id = $1::uuid AND idempotency_key = $2 LIMIT 1`,
        [actor.organisationId, input.idempotencyKey]
      );
      if (existing.rows[0]) {
        const row = existing.rows[0] as { id: string; document_number: string; total_amount: string };
        return {
          id: row.id,
          documentNumber: row.document_number,
          totalAmount: String(row.total_amount),
          replayed: true,
        };
      }

      if (input.prId) {
        const prLock = await tx.query(
          `SELECT id, status FROM public.purchase_requisitions
           WHERE organisation_id = $1::uuid AND id = $2::uuid FOR UPDATE`,
          [actor.organisationId, input.prId]
        );
        if (!prLock.rows[0]) {
          throw new Error('Referenced Purchase Requisition not found in this tenant.');
        }
      }

      const documentNumber = await nextTenantDocNumberInTx(tx, actor.organisationId, 'PO', 'PO');
      const inserted = await tx.query(
        `INSERT INTO public.purchase_orders (
           organisation_id, document_number, pr_id, vendor_id, status,
           currency, subtotal, tax_amount, total_amount, lines, version, idempotency_key
         ) VALUES (
           $1::uuid, $2, $3::uuid, $4::uuid, 'DRAFT',
           $5, $6::numeric, $7::numeric, $8::numeric, $9::jsonb, 1, $10
         ) RETURNING id, document_number`,
        [
          actor.organisationId,
          documentNumber,
          input.prId ?? null,
          input.vendorId ?? null,
          (input.currency || 'INR').slice(0, 3).toUpperCase(),
          subDec.toFixed(4),
          taxDec.toFixed(4),
          totalAmount,
          JSON.stringify(input.lines ?? []),
          input.idempotencyKey,
        ]
      );
      const created = inserted.rows[0] as { id: string; document_number: string };

      await appendChainedAuditInTx(tx, actor, {
        moduleName: 'MM/PO',
        recordId: created.document_number,
        actionType: 'CREATE',
        newValue: { id: created.id, prId: input.prId ?? null, totalAmount },
        reason: input.reason,
      });

      return { id: created.id, documentNumber: created.document_number, totalAmount, replayed: false };
    }
  );
}

/**
 * Atomically posts GRN + stock batch increment + immutable stock ledger + balanced GL
 * entries (Dr Inventory / Cr GR-IR Clearing) + hash-chained audit entry in ONE DB transaction.
 */
export async function postGrnStockAndGlSql(
  actor: SqlTenantActor,
  input: {
    poId?: string;
    vendorId?: string;
    invoiceNumber?: string;
    skuCode: string;
    batchNo: string;
    warehouseCode?: string;
    qtyReceived: number | string;
    unitCost: number | string;
    inventoryAccountCode?: string;
    grIrAccountCode?: string;
    idempotencyKey: string;
    reason?: string;
  }
): Promise<{
  grnId: string;
  grnNumber: string;
  batchId: string;
  balanceAfter: string;
  glAmount: string;
  replayed: boolean;
}> {
  if (!input.idempotencyKey.trim()) {
    throw new Error('idempotencyKey is required for GRN posting.');
  }
  const qtyDec = new Decimal(toNumeric18_4(input.qtyReceived, 'qtyReceived'));
  const costDec = new Decimal(toNumeric18_4(input.unitCost, 'unitCost'));
  if (!qtyDec.greaterThan(0)) {
    throw new Error('qtyReceived must be strictly greater than zero.');
  }
  if (costDec.isNegative()) {
    throw new Error('unitCost cannot be negative.');
  }
  const glAmount = toNumeric18_4(qtyDec.mul(costDec).toString(), 'glAmount');

  return executeWithTenantPool(
    {
      organisationId: actor.organisationId,
      userId: actor.userId,
      isSuperDeveloper: Boolean(actor.isSuperDeveloper),
    },
    async (tx) => {
      const existing = await tx.query(
        `SELECT id, document_number FROM public.grns
         WHERE organisation_id = $1::uuid AND idempotency_key = $2 LIMIT 1`,
        [actor.organisationId, input.idempotencyKey]
      );
      if (existing.rows[0]) {
        const row = existing.rows[0] as { id: string; document_number: string };
        return {
          grnId: row.id,
          grnNumber: row.document_number,
          batchId: '',
          balanceAfter: '0.0000',
          glAmount,
          replayed: true,
        };
      }

      const grnNumber = await nextTenantDocNumberInTx(tx, actor.organisationId, 'GRN', 'GRN');
      const grnRes = await tx.query(
        `INSERT INTO public.grns (
           organisation_id, document_number, po_id, vendor_id, invoice_number,
           status, lines, version, idempotency_key
         ) VALUES (
           $1::uuid, $2, $3::uuid, $4::uuid, $5,
           'RECEIVED', $6::jsonb, 1, $7
         ) RETURNING id, document_number`,
        [
          actor.organisationId,
          grnNumber,
          input.poId ?? null,
          input.vendorId ?? null,
          input.invoiceNumber ?? null,
          JSON.stringify([
            {
              skuCode: input.skuCode,
              batchNo: input.batchNo,
              qtyReceived: qtyDec.toFixed(4),
              unitCost: costDec.toFixed(4),
            },
          ]),
          input.idempotencyKey,
        ]
      );
      const grn = grnRes.rows[0] as { id: string; document_number: string };

      // Upsert or lock existing batch row so concurrent GRNs never lose stock updates
      const batchRes = await tx.query(
        `INSERT INTO public.warehouse_stock_batches (
           organisation_id, sku_code, batch_no, warehouse_code,
           qc_status, qty_on_hand, unit_cost, version
         ) VALUES (
           $1::uuid, $2, $3, $4, 'QUARANTINE', $5::numeric, $6::numeric, 1
         )
         ON CONFLICT (organisation_id, batch_no)
         DO UPDATE SET
           qty_on_hand = public.warehouse_stock_batches.qty_on_hand + EXCLUDED.qty_on_hand,
           unit_cost = EXCLUDED.unit_cost,
           version = public.warehouse_stock_batches.version + 1,
           updated_at = NOW()
         RETURNING id, qty_on_hand`,
        [
          actor.organisationId,
          input.skuCode,
          input.batchNo,
          input.warehouseCode || 'MAIN',
          qtyDec.toFixed(4),
          costDec.toFixed(4),
        ]
      );
      const batch = batchRes.rows[0] as { id: string; qty_on_hand: string };
      const balanceAfter = toNumeric18_4(String(batch.qty_on_hand), 'balanceAfter');

      await tx.query(
        `INSERT INTO public.stock_ledger (
           organisation_id, batch_id, sku_code, batch_no, movement_type,
           reference_doc, qty_delta, balance_after, unit_cost, idempotency_key
         ) VALUES (
           $1::uuid, $2::uuid, $3, $4, 'GRN_RECEIPT',
           $5, $6::numeric, $7::numeric, $8::numeric, $9
         )`,
        [
          actor.organisationId,
          batch.id,
          input.skuCode,
          input.batchNo,
          grn.document_number,
          qtyDec.toFixed(4),
          balanceAfter,
          costDec.toFixed(4),
          `${input.idempotencyKey}:LEDGER`,
        ]
      );

      // Balanced double-entry GL posting (Dr Inventory == Cr GR/IR)
      if (new Decimal(glAmount).greaterThan(0)) {
        const glDoc = await nextTenantDocNumberInTx(tx, actor.organisationId, 'GL', 'GL');
        await tx.query(
          `INSERT INTO public.gl_entries (
             organisation_id, document_number, account_code, debit, credit,
             currency, reference_type, reference_id, narration, idempotency_key
           ) VALUES
             ($1::uuid, $2, $3, $5::numeric, 0.0000, 'INR', 'GRN', $6, $7, $8),
             ($1::uuid, $2, $4, 0.0000, $5::numeric, 'INR', 'GRN', $6, $7, $8)`,
          [
            actor.organisationId,
            glDoc,
            input.inventoryAccountCode || '1300-INVENTORY',
            input.grIrAccountCode || '2110-GR-IR-CLEARING',
            glAmount,
            grn.document_number,
            `GRN receipt ${grn.document_number} batch ${input.batchNo}`,
            `${input.idempotencyKey}:GL`,
          ]
        );
      }

      await appendChainedAuditInTx(tx, actor, {
        moduleName: 'MM/GRN',
        recordId: grn.document_number,
        actionType: 'CREATE',
        newValue: {
          grnId: grn.id,
          batchId: batch.id,
          skuCode: input.skuCode,
          batchNo: input.batchNo,
          qtyReceived: qtyDec.toFixed(4),
          balanceAfter,
          glAmount,
        },
        reason: input.reason,
      });

      return {
        grnId: grn.id,
        grnNumber: grn.document_number,
        batchId: batch.id,
        balanceAfter,
        glAmount,
        replayed: false,
      };
    }
  );
}

/**
 * Concurrency-safe stock issue using SELECT ... FOR UPDATE row locking.
 * Rejects any issue that would drive qty_on_hand negative.
 */
export async function issueStockSql(
  actor: SqlTenantActor,
  input: {
    batchNo: string;
    qtyIssue: number | string;
    referenceDoc: string;
    movementType?: 'DISPENSE' | 'DISPATCH_OUT' | 'ADJUSTMENT';
    idempotencyKey: string;
    reason?: string;
  }
): Promise<{ batchId: string; balanceAfter: string; replayed: boolean }> {
  const issueDec = new Decimal(toNumeric18_4(input.qtyIssue, 'qtyIssue'));
  if (!issueDec.greaterThan(0)) {
    throw new Error('qtyIssue must be strictly greater than zero.');
  }

  return executeWithTenantPool(
    {
      organisationId: actor.organisationId,
      userId: actor.userId,
      isSuperDeveloper: Boolean(actor.isSuperDeveloper),
    },
    async (tx) => {
      const replay = await tx.query(
        `SELECT batch_id, balance_after FROM public.stock_ledger
         WHERE organisation_id = $1::uuid AND idempotency_key = $2 LIMIT 1`,
        [actor.organisationId, input.idempotencyKey]
      );
      if (replay.rows[0]) {
        const row = replay.rows[0] as { batch_id: string; balance_after: string };
        return { batchId: row.batch_id, balanceAfter: String(row.balance_after), replayed: true };
      }

      const locked = await tx.query(
        `SELECT id, sku_code, qty_on_hand, unit_cost, version
         FROM public.warehouse_stock_batches
         WHERE organisation_id = $1::uuid AND batch_no = $2
         FOR UPDATE`,
        [actor.organisationId, input.batchNo]
      );
      const batch = locked.rows[0] as
        | { id: string; sku_code: string; qty_on_hand: string; unit_cost: string; version: string | number }
        | undefined;
      if (!batch) {
        throw new Error(`Stock batch ${input.batchNo} not found for this tenant.`);
      }

      const onHand = new Decimal(batch.qty_on_hand);
      const nextBalance = onHand.minus(issueDec);
      if (nextBalance.isNegative()) {
        throw new Error(
          `Insufficient stock on batch ${input.batchNo}: available ${onHand.toFixed(4)}, requested ${issueDec.toFixed(4)}.`
        );
      }

      const balanceAfter = toNumeric18_4(nextBalance.toString(), 'balanceAfter');
      await tx.query(
        `UPDATE public.warehouse_stock_batches
         SET qty_on_hand = $1::numeric, version = version + 1, updated_at = NOW()
         WHERE id = $2::uuid AND organisation_id = $3::uuid`,
        [balanceAfter, batch.id, actor.organisationId]
      );

      await tx.query(
        `INSERT INTO public.stock_ledger (
           organisation_id, batch_id, sku_code, batch_no, movement_type,
           reference_doc, qty_delta, balance_after, unit_cost, idempotency_key
         ) VALUES (
           $1::uuid, $2::uuid, $3, $4, $5,
           $6, $7::numeric, $8::numeric, $9::numeric, $10
         )`,
        [
          actor.organisationId,
          batch.id,
          batch.sku_code,
          input.batchNo,
          input.movementType || 'DISPENSE',
          input.referenceDoc,
          issueDec.neg().toFixed(4),
          balanceAfter,
          batch.unit_cost,
          input.idempotencyKey,
        ]
      );

      await appendChainedAuditInTx(tx, actor, {
        moduleName: 'WM/STOCK',
        recordId: input.batchNo,
        actionType: 'UPDATE',
        oldValue: { qtyOnHand: onHand.toFixed(4) },
        newValue: { qtyOnHand: balanceAfter, issued: issueDec.toFixed(4), referenceDoc: input.referenceDoc },
        reason: input.reason,
      });

      return { batchId: batch.id, balanceAfter, replayed: false };
    }
  );
}

export async function listPurchaseOrdersSql(
  actor: SqlTenantActor,
  pagination?: PaginationParams
): Promise<{ rows: unknown[]; limit: number; offset: number }> {
  const { limit, offset } = clampPagination(pagination);
  return executeWithTenantPool(
    {
      organisationId: actor.organisationId,
      userId: actor.userId,
      isSuperDeveloper: Boolean(actor.isSuperDeveloper),
    },
    async (tx) => {
      const res = await tx.query(
        `SELECT id, document_number, pr_id, vendor_id, status, currency,
                subtotal, tax_amount, total_amount, version, created_at, updated_at
         FROM public.purchase_orders
         WHERE organisation_id = $1::uuid
         ORDER BY created_at DESC
         LIMIT $2 OFFSET $3`,
        [actor.organisationId, limit, offset]
      );
      return { rows: res.rows, limit, offset };
    }
  );
}

export async function listStockBatchesSql(
  actor: SqlTenantActor,
  pagination?: PaginationParams
): Promise<{ rows: unknown[]; limit: number; offset: number }> {
  const { limit, offset } = clampPagination(pagination);
  return executeWithTenantPool(
    {
      organisationId: actor.organisationId,
      userId: actor.userId,
      isSuperDeveloper: Boolean(actor.isSuperDeveloper),
    },
    async (tx) => {
      const res = await tx.query(
        `SELECT id, sku_code, batch_no, warehouse_code, bin_location, qc_status,
                qty_on_hand, qty_reserved, unit_cost, expiry_date, version, updated_at
         FROM public.warehouse_stock_batches
         WHERE organisation_id = $1::uuid
         ORDER BY updated_at DESC
         LIMIT $2 OFFSET $3`,
        [actor.organisationId, limit, offset]
      );
      return { rows: res.rows, limit, offset };
    }
  );
}

export async function listGlEntriesSql(
  actor: SqlTenantActor,
  pagination?: PaginationParams
): Promise<{ rows: unknown[]; limit: number; offset: number }> {
  const { limit, offset } = clampPagination(pagination);
  return executeWithTenantPool(
    {
      organisationId: actor.organisationId,
      userId: actor.userId,
      isSuperDeveloper: Boolean(actor.isSuperDeveloper),
    },
    async (tx) => {
      const res = await tx.query(
        `SELECT id, document_number, account_code, debit, credit, currency,
                reference_type, reference_id, narration, posted_at
         FROM public.gl_entries
         WHERE organisation_id = $1::uuid
         ORDER BY posted_at DESC
         LIMIT $2 OFFSET $3`,
        [actor.organisationId, limit, offset]
      );
      return { rows: res.rows, limit, offset };
    }
  );
}
