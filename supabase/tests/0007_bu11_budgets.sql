-- BU-11 integration smoke tests. Run after BU-06 through BU-10 migrations/tests.
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);

DO $$
DECLARE
  v_period uuid;
  v_budget_a uuid;
  v_budget_b uuid;
  v_tx_count integer;
  v_available bigint;
  v_spend_tx uuid;
  v_spend_root uuid;
  v_reversal uuid;
  v_budget_balance bigint;
  v_future_period uuid;
  v_future_budget_balance bigint;
BEGIN
  SELECT id INTO v_period
  FROM public.periods
  WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111'
    AND start_date <= DATE '2026-12-20' AND end_date >= DATE '2026-12-20'
  ORDER BY start_date DESC
  LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'BU-11 period missing'; END IF;

  SELECT budget_id INTO v_budget_a
  FROM public.save_budget(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'name', 'BU11 Budget A',
    'category_id', '44444444-aaaa-4444-8444-444444444444',
    'rollover_rule', 'carry'
  ));
  SELECT budget_id INTO v_budget_b
  FROM public.save_budget(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'name', 'BU11 Budget B',
    'category_id', '44444444-aaaa-4444-8444-444444444444',
    'rollover_rule', 'reset'
  ));

  PERFORM public.allocate_budget(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'period_id', v_period,
    'budget_id', v_budget_a,
    'amount', '20',
    'idempotency_key', 'bu11-allocation-a'
  ));
  PERFORM public.allocate_budget(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'period_id', v_period,
    'budget_id', v_budget_b,
    'amount', '20',
    'idempotency_key', 'bu11-allocation-b'
  ));

  SELECT available INTO v_available
  FROM public.get_budget_overview(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'period_id', v_period
  ));
  IF v_available < 0 THEN RAISE EXCEPTION 'available funds became negative'; END IF;

  PERFORM public.allocate_budget(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'period_id', v_period,
    'budget_id', v_budget_a,
    'amount', '20',
    'idempotency_key', 'bu11-allocation-a'
  ));
  SELECT count(*) INTO v_tx_count
  FROM public.transactions
  WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111'
    AND idempotency_key = 'bu11-allocation-a';
  IF v_tx_count <> 1 THEN RAISE EXCEPTION 'allocation retry duplicated transaction'; END IF;

  PERFORM public.transfer_budget(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'period_id', v_period,
    'source_budget_id', v_budget_a,
    'destination_budget_id', v_budget_b,
    'amount', '10',
    'idempotency_key', 'bu11-transfer'
  ));

  SELECT transaction_id INTO v_spend_tx
  FROM public.post_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'expense', 'amount', '10', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu11-budgeted-expense',
    'splits', jsonb_build_array(jsonb_build_object(
      'category_id', NULL, 'budget_id', v_budget_b, 'amount', '10'
    ))
  ));
  SELECT coalesce(sum(amount_signed), 0) INTO v_budget_balance
  FROM public.budget_entries WHERE budget_id = v_budget_b AND period_id = v_period;
  IF v_budget_balance <> 20 THEN RAISE EXCEPTION 'budget spend was not recorded atomically'; END IF;

  SELECT root_id INTO v_spend_root FROM public.transactions WHERE id = v_spend_tx;
  SELECT reversal_id INTO v_reversal FROM public.reverse_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'root_id', v_spend_root, 'reason', 'Test pembatalan budget'
  ));
  SELECT coalesce(sum(amount_signed), 0) INTO v_budget_balance
  FROM public.budget_entries WHERE budget_id = v_budget_b AND period_id = v_period;
  IF v_budget_balance <> 30 OR v_reversal IS NULL THEN RAISE EXCEPTION 'budget reversal was not recorded'; END IF;

  SELECT id INTO v_future_period FROM public.periods
  WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111'
    AND start_date = '2027-01-01' AND end_date = '2027-02-28';
  PERFORM public.allocate_budget(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'period_id', v_future_period,
    'budget_id', v_budget_a,
    'amount', '7',
    'idempotency_key', 'bu11-next-period-allocation'
  ));
  SELECT coalesce(sum(amount_signed), 0) INTO v_budget_balance
  FROM public.budget_entries WHERE budget_id = v_budget_a AND period_id = v_period;
  SELECT coalesce(sum(amount_signed), 0) INTO v_future_budget_balance
  FROM public.budget_entries WHERE budget_id = v_budget_a AND period_id = v_future_period;
  IF v_budget_balance <> 10 OR v_future_budget_balance <> 7 THEN
    RAISE EXCEPTION 'reused budget allocation leaked across periods: % / %', v_budget_balance, v_future_budget_balance;
  END IF;
END $$;

DO $$
DECLARE
  v_period uuid;
  v_budget uuid;
BEGIN
  SELECT id INTO v_period FROM public.periods
  WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111'
    AND start_date <= DATE '2026-12-20' AND end_date >= DATE '2026-12-20'
  ORDER BY start_date DESC LIMIT 1;
  SELECT id INTO v_budget FROM public.budgets
  WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111'
  ORDER BY created_at DESC LIMIT 1;
  PERFORM public.allocate_budget(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'period_id', v_period, 'budget_id', v_budget, 'amount', '999999999',
    'idempotency_key', 'bu11-overallocate'
  ));
  RAISE EXCEPTION 'over-allocation was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'INSUFFICIENT_FUNDS' THEN RAISE; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', false);
DO $$
DECLARE
  v_category uuid := '44444444-aaaa-4444-8444-444444444444';
BEGIN
  PERFORM public.save_budget(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'name', 'BU11 Outsider', 'category_id', v_category, 'rollover_rule', 'carry'
  ));
  RAISE EXCEPTION 'non-member budget write was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'FORBIDDEN' THEN RAISE; END IF;
END $$;
