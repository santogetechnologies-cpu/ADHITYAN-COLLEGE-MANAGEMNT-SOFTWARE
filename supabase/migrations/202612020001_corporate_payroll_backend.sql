-- Corporate Salary Disbursement Backend Migration
-- Adds atomic payout tracking, beneficiary verification metadata, scheduling,
-- Draft item adjustment RPC, and webhook settlement RPC.

ALTER TABLE public.staff_service_records
  ADD COLUMN IF NOT EXISTS bank_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS bank_verified_name text,
  ADD COLUMN IF NOT EXISTS bank_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS razorpayx_fund_account_id text;

ALTER TABLE public.staff_payroll_runs
  ADD COLUMN IF NOT EXISTS scheduled_for timestamptz,
  ADD COLUMN IF NOT EXISTS approval_threshold_exceeded boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.corporate_payroll_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_run_id uuid NOT NULL REFERENCES public.staff_payroll_runs(id) ON DELETE CASCADE,
  payroll_item_id uuid NOT NULL REFERENCES public.staff_payroll_items(id) ON DELETE CASCADE,
  user_id uuid,
  employee_code text NOT NULL,
  employee_name text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  bank_account_masked text NOT NULL,
  bank_ifsc text NOT NULL,
  beneficiary_verified boolean NOT NULL DEFAULT false,
  provider text NOT NULL DEFAULT 'razorpayx',
  provider_payout_id text,
  provider_fund_account_id text,
  utr text,
  transfer_mode text NOT NULL DEFAULT 'NEFT',
  status text NOT NULL DEFAULT 'Queued' CHECK (status IN ('Queued', 'Processing', 'Verified', 'Failed', 'Reversed')),
  attempt_count integer NOT NULL DEFAULT 1 CHECK (attempt_count >= 1),
  idempotency_key text NOT NULL UNIQUE,
  failure_reason text,
  initiated_by uuid,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payroll_run_id, payroll_item_id)
);

CREATE INDEX IF NOT EXISTS corporate_payroll_payouts_run_idx
  ON public.corporate_payroll_payouts (payroll_run_id, status);
CREATE INDEX IF NOT EXISTS corporate_payroll_payouts_provider_idx
  ON public.corporate_payroll_payouts (provider_payout_id)
  WHERE provider_payout_id IS NOT NULL;

ALTER TABLE public.corporate_payroll_payouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS corporate_payouts_select ON public.corporate_payroll_payouts;
CREATE POLICY corporate_payouts_select
  ON public.corporate_payroll_payouts
  FOR SELECT
  TO authenticated
  USING (
    public.get_current_user_role() = ANY (ARRAY['admin', 'principal', 'hr_manager', 'finance_manager', 'accountant'])
    OR user_id = auth.uid()
  );

-- Atomic RPC: adjust permitted deductions/special allowance on a Draft payroll item
CREATE OR REPLACE FUNCTION public.payroll_item_adjust(
  p_item_id uuid,
  p_special_allowance numeric,
  p_tds_deduction numeric,
  p_other_deductions numeric
)
RETURNS public.staff_payroll_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := public.get_current_user_role();
  v_item public.staff_payroll_items;
  v_run public.staff_payroll_runs;
  v_gross numeric(10,2);
  v_ded numeric(10,2);
  v_net numeric(10,2);
BEGIN
  IF v_role NOT IN ('admin', 'hr_manager') THEN
    RAISE EXCEPTION 'Only HR or Admin can adjust draft payroll items.';
  END IF;

  IF p_special_allowance < 0 OR p_tds_deduction < 0 OR p_other_deductions < 0 THEN
    RAISE EXCEPTION 'Adjustment amounts cannot be negative.';
  END IF;

  SELECT * INTO v_item FROM public.staff_payroll_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payroll item not found.';
  END IF;

  SELECT * INTO v_run FROM public.staff_payroll_runs WHERE id = v_item.payroll_run_id FOR UPDATE;
  IF NOT FOUND OR v_run.status <> 'Draft' THEN
    RAISE EXCEPTION 'Only Draft payroll batches can be adjusted.';
  END IF;

  v_gross := round((v_item.basic_earned + v_item.da_earned + v_item.hra_earned + p_special_allowance)::numeric, 2);
  v_ded := round((v_item.epf_deduction + v_item.esi_deduction + v_item.pt_deduction + p_tds_deduction + p_other_deductions)::numeric, 2);
  v_net := round((v_gross - v_ded)::numeric, 2);

  IF v_net < 0 THEN
    RAISE EXCEPTION 'Total deductions (₹%) exceed gross salary (₹%).', v_ded, v_gross;
  END IF;

  UPDATE public.staff_payroll_items
  SET
    special_allowance = round(p_special_allowance, 2),
    tds_deduction = round(p_tds_deduction, 2),
    other_deductions = round(p_other_deductions, 2),
    gross_salary = v_gross,
    total_deductions = v_ded,
    net_salary = v_net
  WHERE id = p_item_id
  RETURNING * INTO v_item;

  UPDATE public.staff_payroll_runs
  SET
    total_gross_disbursed = COALESCE((SELECT sum(gross_salary) FROM public.staff_payroll_items WHERE payroll_run_id = v_run.id), 0),
    total_deductions = COALESCE((SELECT sum(total_deductions) FROM public.staff_payroll_items WHERE payroll_run_id = v_run.id), 0),
    total_net_disbursed = COALESCE((SELECT sum(net_salary) FROM public.staff_payroll_items WHERE payroll_run_id = v_run.id), 0)
  WHERE id = v_run.id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (
    auth.uid(),
    v_role,
    'payroll_item_adjusted',
    'staff_payroll_item',
    p_item_id::text,
    jsonb_build_object('special_allowance', p_special_allowance, 'tds_deduction', p_tds_deduction, 'other_deductions', p_other_deductions, 'net_salary', v_net)
  );

  RETURN v_item;
END;
$$;

-- Atomic RPC: schedule an Approved payroll batch
CREATE OR REPLACE FUNCTION public.payroll_run_schedule(
  p_run_id uuid,
  p_scheduled_for timestamptz
)
RETURNS public.staff_payroll_runs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := public.get_current_user_role();
  v_run public.staff_payroll_runs;
BEGIN
  IF v_role NOT IN ('admin', 'hr_manager', 'finance_manager') THEN
    RAISE EXCEPTION 'Insufficient permissions to schedule payroll.';
  END IF;

  UPDATE public.staff_payroll_runs
  SET scheduled_for = p_scheduled_for
  WHERE id = p_run_id AND status = 'Approved'
  RETURNING * INTO v_run;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only Approved payroll batches can be scheduled.';
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), v_role, 'payroll_run_scheduled', 'staff_payroll_run', p_run_id::text, jsonb_build_object('scheduled_for', p_scheduled_for));

  RETURN v_run;
END;
$$;

-- Atomic RPC: settle or fail a corporate bank payout from webhook / bank verification
CREATE OR REPLACE FUNCTION public.corporate_payout_settle_webhook(
  p_provider_payout_id text,
  p_status text,
  p_utr text DEFAULT NULL,
  p_failure_reason text DEFAULT NULL,
  p_event_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payout public.corporate_payroll_payouts;
  v_run public.staff_payroll_runs;
  v_pending_count integer;
  v_marker text;
BEGIN
  SELECT * INTO v_payout
  FROM public.corporate_payroll_payouts
  WHERE provider_payout_id = p_provider_payout_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNKNOWN_PAYOUT');
  END IF;

  -- Never downgrade a Verified transfer unless bank explicitly reversed it
  IF v_payout.status = 'Verified' AND p_status NOT IN ('Verified', 'Reversed') THEN
    RETURN jsonb_build_object('ok', true, 'code', 'ALREADY_VERIFIED');
  END IF;

  UPDATE public.corporate_payroll_payouts
  SET
    status = p_status,
    utr = COALESCE(NULLIF(p_utr, ''), utr),
    failure_reason = CASE WHEN p_status IN ('Failed', 'Reversed') THEN COALESCE(NULLIF(p_failure_reason, ''), failure_reason) ELSE NULL END,
    verified_at = CASE WHEN p_status = 'Verified' THEN COALESCE(verified_at, now()) ELSE verified_at END,
    updated_at = now()
  WHERE id = v_payout.id
  RETURNING * INTO v_payout;

  IF p_status = 'Verified' THEN
    UPDATE public.staff_payroll_items
    SET status = 'Paid', payment_reference = COALESCE(NULLIF(p_utr, ''), p_provider_payout_id)
    WHERE id = v_payout.payroll_item_id;

    v_marker := '[Payout:' || p_provider_payout_id || ']';
    IF NOT EXISTS (SELECT 1 FROM public.finance_transactions WHERE description ILIKE '%' || v_marker || '%') THEN
      INSERT INTO public.finance_transactions (type, amount, department, description, status, urgency)
      VALUES (
        'Payroll',
        v_payout.amount,
        'Human Resources',
        'Bank-Verified Salary ' || v_payout.employee_code || ' (' || v_payout.employee_name || ') ' || v_marker || COALESCE(' UTR:' || NULLIF(p_utr, ''), ''),
        'Approved',
        'normal'
      );
    END IF;
  ELSIF p_status IN ('Failed', 'Reversed') THEN
    UPDATE public.staff_payroll_items
    SET status = p_status
    WHERE id = v_payout.payroll_item_id;

    v_marker := '[PayoutFail:' || p_provider_payout_id || ':' || COALESCE(p_event_id, p_status) || ']';
    IF NOT EXISTS (SELECT 1 FROM public.finance_transactions WHERE description ILIKE '%' || v_marker || '%') THEN
      INSERT INTO public.finance_transactions (type, amount, department, description, status, urgency)
      VALUES (
        CASE WHEN p_status = 'Reversed' THEN 'Payroll Reversal' ELSE 'Payroll Failed' END,
        v_payout.amount,
        'Human Resources',
        'Bank Payout ' || p_status || ' for ' || v_payout.employee_code || ' ' || v_marker || COALESCE(' — ' || NULLIF(p_failure_reason, ''), ''),
        'Rejected',
        'high'
      );
    END IF;
  END IF;

  -- If every item in the batch is Verified, mark the run Disbursed
  SELECT count(*) INTO v_pending_count
  FROM public.staff_payroll_items i
  LEFT JOIN public.corporate_payroll_payouts p ON p.payroll_item_id = i.id
  WHERE i.payroll_run_id = v_payout.payroll_run_id
    AND COALESCE(p.status, 'Pending') <> 'Verified';

  IF v_pending_count = 0 THEN
    SELECT * INTO v_run FROM public.staff_payroll_runs WHERE id = v_payout.payroll_run_id FOR UPDATE;
    IF v_run.status = 'Approved' THEN
      UPDATE public.staff_payroll_runs
      SET status = 'Disbursed', disbursed_at = now(), payment_reference = COALESCE(NULLIF(p_utr, ''), p_provider_payout_id)
      WHERE id = v_run.id;
    END IF;
  END IF;

  INSERT INTO public.audit_logs (actor_role, action, entity_type, entity_id, metadata)
  VALUES (
    'system',
    'corporate_payout_' || lower(p_status),
    'corporate_payroll_payout',
    v_payout.id::text,
    jsonb_build_object('provider_payout_id', p_provider_payout_id, 'utr', p_utr, 'event_id', p_event_id, 'failure_reason', p_failure_reason)
  );

  RETURN jsonb_build_object('ok', true, 'status', p_status, 'utr', v_payout.utr);
END;
$$;
