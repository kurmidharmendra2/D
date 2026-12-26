-- ============================================================================
-- Migration 004: Atomic Transactions & Race-Safe Lockout Functions
-- Dharmendra.ai Studio — PostgreSQL 15+ / Supabase
--
-- Eliminates parallel race conditions on:
--   * Failed login counting & 3-strike / 3-hour account lockout
--   * GRN stock receipts with idempotency keys & balanced GL posting
--   * Warehouse stock deductions preventing negative balances
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Atomic Failed Login Attempt & Exact 3-Attempt / 3-Hour Lockout
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION record_failed_login_attempt(
  p_user_id UUID,
  p_ip      TEXT DEFAULT NULL
)
RETURNS TABLE (
  failed_attempts INTEGER,
  locked_until    TIMESTAMPTZ,
  just_locked     BOOLEAN
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_org_id    UUID;
  v_role      TEXT;
  v_attempts  INTEGER;
  v_locked    TIMESTAMPTZ;
  v_now       TIMESTAMPTZ := NOW();
  v_triggered BOOLEAN := FALSE;
BEGIN
  SELECT u.organisation_id, u.role, u.failed_login_attempts, u.locked_until
    INTO v_org_id, v_role, v_attempts, v_locked
    FROM erp_users u
   WHERE u.id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- If previous lock has expired, reset counter before counting the new attempt
  IF v_locked IS NOT NULL AND v_locked <= v_now THEN
    v_attempts := 0;
    v_locked := NULL;
  END IF;

  v_attempts := v_attempts + 1;

  IF v_attempts >= 3 AND (v_locked IS NULL OR v_locked <= v_now) THEN
    v_locked := v_now + INTERVAL '3 hours';
    v_triggered := TRUE;
  END IF;

  UPDATE erp_users
     SET failed_login_attempts = v_attempts,
         locked_until = v_locked,
         last_failed_login_at = v_now,
         updated_at = v_now
   WHERE id = p_user_id;

  IF v_triggered THEN
    INSERT INTO audit_logs (
      organisation_id, actor_user_id, actor_role, module_name, record_id,
      action_type, new_value, reason_for_change, ip_or_device_info, entry_hash
    ) VALUES (
      v_org_id, p_user_id::text, v_role, 'AUTH', p_user_id::text,
      'LOGIN_LOCKOUT',
      jsonb_build_object('failed_attempts', v_attempts, 'locked_until', v_locked),
      'Automatic 3-hour lockout after 3 consecutive failed login attempts',
      p_ip,
      encode(digest(p_user_id::text || v_now::text || 'LOGIN_LOCKOUT', 'sha256'), 'hex')
    );
  END IF;

  RETURN QUERY SELECT v_attempts, v_locked, v_triggered;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Atomic Successful Login Reset
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION record_successful_login(
  p_user_id UUID,
  p_ip      TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_org_id UUID;
  v_role   TEXT;
  v_now    TIMESTAMPTZ := NOW();
BEGIN
  UPDATE erp_users
     SET failed_login_attempts = 0,
         locked_until = NULL,
         last_successful_login_at = v_now,
         updated_at = v_now
   WHERE id = p_user_id
   RETURNING organisation_id, role INTO v_org_id, v_role;

  IF FOUND THEN
    INSERT INTO audit_logs (
      organisation_id, actor_user_id, actor_role, module_name, record_id,
      action_type, new_value, reason_for_change, ip_or_device_info, entry_hash
    ) VALUES (
      v_org_id, p_user_id::text, v_role, 'AUTH', p_user_id::text,
      'LOGIN',
      jsonb_build_object('logged_in_at', v_now),
      'Password authentication succeeded',
      p_ip,
      encode(digest(p_user_id::text || v_now::text || 'LOGIN', 'sha256'), 'hex')
    );
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Atomic GRN Posting with Idempotency & Balanced Double-Entry GL
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION post_grn_atomic(
  p_org_id        UUID,
  p_idem_key      TEXT,
  p_grn_doc       TEXT,
  p_sku_code      TEXT,
  p_batch_no      TEXT,
  p_qty           NUMERIC(18,4),
  p_unit_cost     NUMERIC(18,4),
  p_actor_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_existing   JSONB;
  v_batch_id   UUID;
  v_new_bal    NUMERIC(18,4);
  v_total_val  NUMERIC(18,4);
  v_response   JSONB;
BEGIN
  IF p_qty <= 0 OR p_unit_cost < 0 THEN
    RAISE EXCEPTION 'Invalid GRN quantity or unit cost.';
  END IF;

  -- Idempotency check
  SELECT response_json INTO v_existing
    FROM idempotency_keys
   WHERE organisation_id = p_org_id
     AND idem_key = p_idem_key
   FOR UPDATE;

  IF FOUND AND v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  -- Lock or create stock batch atomically
  SELECT id, qty_on_hand + p_qty
    INTO v_batch_id, v_new_bal
    FROM warehouse_stock_batches
   WHERE organisation_id = p_org_id
     AND batch_no = p_batch_no
   FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO warehouse_stock_batches (
      organisation_id, sku_code, batch_no, qty_on_hand, unit_cost, qc_status
    ) VALUES (
      p_org_id, p_sku_code, p_batch_no, p_qty, p_unit_cost, 'QUARANTINE'
    )
    RETURNING id, qty_on_hand INTO v_batch_id, v_new_bal;
  ELSE
    UPDATE warehouse_stock_batches
       SET qty_on_hand = v_new_bal,
           unit_cost = p_unit_cost,
           updated_at = NOW()
     WHERE id = v_batch_id;
  END IF;

  INSERT INTO stock_ledger (
    organisation_id, batch_id, sku_code, batch_no, movement_type,
    reference_doc, qty_delta, balance_after, unit_cost, actor_user_id
  ) VALUES (
    p_org_id, v_batch_id, p_sku_code, p_batch_no, 'GRN_RECEIPT',
    p_grn_doc, p_qty, v_new_bal, p_unit_cost, p_actor_user_id
  );

  v_total_val := ROUND(p_qty * p_unit_cost, 4);
  IF v_total_val > 0 THEN
    -- Balanced double-entry GL posting (Dr Inventory, Cr GRN Clearing)
    INSERT INTO gl_entries (organisation_id, document_number, account_code, debit, credit, reference_type, reference_id, narration, posted_by)
    VALUES
      (p_org_id, p_grn_doc, '1300-INVENTORY', v_total_val, 0.0000, 'GRN', p_grn_doc, 'Atomic GRN receipt debit', p_actor_user_id),
      (p_org_id, p_grn_doc, '2110-GRN-CLEARING', 0.0000, v_total_val, 'GRN', p_grn_doc, 'Atomic GRN clearing credit', p_actor_user_id);
  END IF;

  v_response := jsonb_build_object(
    'ok', TRUE,
    'batchId', v_batch_id,
    'batchNo', p_batch_no,
    'balanceAfter', v_new_bal,
    'ledgerAmount', v_total_val
  );

  INSERT INTO idempotency_keys (organisation_id, idem_key, operation, response_json)
  VALUES (p_org_id, p_idem_key, 'POST_GRN_ATOMIC', v_response)
  ON CONFLICT (organisation_id, idem_key) DO NOTHING;

  RETURN v_response;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Atomic Non-Negative Stock Deduction
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION deduct_stock_atomic(
  p_org_id        UUID,
  p_batch_no      TEXT,
  p_qty           NUMERIC(18,4),
  p_reference_doc TEXT,
  p_movement_type TEXT,
  p_actor_user_id UUID
)
RETURNS NUMERIC(18,4)
LANGUAGE plpgsql
AS $$
DECLARE
  v_batch_id UUID;
  v_sku_code TEXT;
  v_current  NUMERIC(18,4);
  v_cost     NUMERIC(18,4);
  v_new_bal  NUMERIC(18,4);
BEGIN
  IF p_qty <= 0 THEN
    RAISE EXCEPTION 'Deduction quantity must be strictly positive.';
  END IF;

  SELECT id, sku_code, qty_on_hand, unit_cost
    INTO v_batch_id, v_sku_code, v_current, v_cost
    FROM warehouse_stock_batches
   WHERE organisation_id = p_org_id
     AND batch_no = p_batch_no
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch % not found in organisation %.', p_batch_no, p_org_id;
  END IF;

  IF v_current < p_qty THEN
    RAISE EXCEPTION 'Insufficient stock for batch %: available %, requested %.', p_batch_no, v_current, p_qty;
  END IF;

  v_new_bal := v_current - p_qty;

  UPDATE warehouse_stock_batches
     SET qty_on_hand = v_new_bal,
         updated_at = NOW()
   WHERE id = v_batch_id;

  INSERT INTO stock_ledger (
    organisation_id, batch_id, sku_code, batch_no, movement_type,
    reference_doc, qty_delta, balance_after, unit_cost, actor_user_id
  ) VALUES (
    p_org_id, v_batch_id, v_sku_code, p_batch_no, p_movement_type,
    p_reference_doc, -p_qty, v_new_bal, v_cost, p_actor_user_id
  );

  RETURN v_new_bal;
END;
$$;
