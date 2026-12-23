-- BU-25: synthetic savings goal, idempotency, available-funds and RLS checks.
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);

DO $$
DECLARE
  v_workspace uuid := '11111111-aaaa-4111-8111-111111111111';
  v_period uuid;
  v_goal uuid;
  v_before_available bigint;
  v_after_available bigint;
  v_cash_before bigint;
  v_cash_after bigint;
  v_balance bigint;
  v_entries integer;
  v_tx_count integer;
  v_withdrawal_root uuid;
  v_reversal uuid;
BEGIN
  SELECT p.id INTO v_period
  FROM public.periods AS p
  JOIN public.workspaces AS w ON w.id = p.workspace_id
  WHERE p.workspace_id = v_workspace AND p.status = 'open'
    AND (now() AT TIME ZONE w.timezone)::date BETWEEN p.start_date AND p.end_date;
  IF v_period IS NULL THEN RAISE EXCEPTION 'BU-25 active period missing'; END IF;

  PERFORM public.post_transaction(jsonb_build_object(
    'workspace_id', v_workspace, 'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'opening', 'amount', '1000',
    'effective_date', (now() AT TIME ZONE 'Asia/Jakarta')::date::text,
    'idempotency_key', 'bu25-savings-fixture-opening', 'splits', '[]'::jsonb
  ));

  SELECT o.available INTO v_before_available
  FROM public.get_budget_overview(jsonb_build_object('workspace_id', v_workspace, 'period_id', v_period)) AS o;
  SELECT coalesce(sum(le.amount_signed), 0) INTO v_cash_before
  FROM public.ledger_entries AS le
  JOIN public.accounts AS a ON a.id = le.account_id
  WHERE a.workspace_id = v_workspace AND a.period_id = v_period AND a.type IN ('cash','bank','e_wallet');

  SELECT goal_id INTO v_goal FROM public.save_savings_goal(jsonb_build_object(
    'workspace_id', v_workspace, 'name', 'BU25 emergency fund',
    'target_amount', '500', 'target_date', null
  ));
  SELECT coalesce(sum(amount_signed), 0) INTO v_balance
  FROM public.savings_entries WHERE goal_id = v_goal;
  IF v_balance <> 0 THEN RAISE EXCEPTION 'creating a goal must not create a deposit'; END IF;

  PERFORM public.allocate_savings(jsonb_build_object(
    'workspace_id', v_workspace, 'goal_id', v_goal, 'amount', '200', 'idempotency_key', 'bu25-deposit'
  ));
  PERFORM public.allocate_savings(jsonb_build_object(
    'workspace_id', v_workspace, 'goal_id', v_goal, 'amount', '200', 'idempotency_key', 'bu25-deposit'
  ));
  SELECT count(*) INTO v_entries FROM public.savings_entries WHERE goal_id = v_goal AND amount_signed = 200;
  IF v_entries <> 1 THEN RAISE EXCEPTION 'deposit retry duplicated entry'; END IF;
  SELECT count(*) INTO v_tx_count FROM public.transactions
  WHERE workspace_id = v_workspace AND idempotency_key = 'bu25-deposit';
  IF v_tx_count <> 1 THEN RAISE EXCEPTION 'deposit retry duplicated transaction'; END IF;

  SELECT o.available, o.savings INTO v_after_available, v_balance
  FROM public.get_budget_overview(jsonb_build_object('workspace_id', v_workspace, 'period_id', v_period)) AS o;
  IF v_balance <> 200 OR v_before_available - v_after_available <> 200 THEN
    RAISE EXCEPTION 'savings reservation was not reflected in available funds';
  END IF;
  SELECT coalesce(sum(le.amount_signed), 0) INTO v_cash_after
  FROM public.ledger_entries AS le
  JOIN public.accounts AS a ON a.id = le.account_id
  WHERE a.workspace_id = v_workspace AND a.period_id = v_period AND a.type IN ('cash','bank','e_wallet');
  IF v_cash_after <> v_cash_before THEN RAISE EXCEPTION 'deposit changed cash ledger'; END IF;

  PERFORM public.withdraw_savings(jsonb_build_object(
    'workspace_id', v_workspace, 'goal_id', v_goal, 'amount', '50', 'idempotency_key', 'bu25-withdraw'
  ));
  PERFORM public.withdraw_savings(jsonb_build_object(
    'workspace_id', v_workspace, 'goal_id', v_goal, 'amount', '50', 'idempotency_key', 'bu25-withdraw'
  ));
  SELECT t.root_id INTO v_withdrawal_root FROM public.transactions AS t
  WHERE t.workspace_id = v_workspace AND t.idempotency_key = 'bu25-withdraw';
  SELECT reversal_id INTO v_reversal FROM public.reverse_transaction(jsonb_build_object(
    'workspace_id', v_workspace, 'root_id', v_withdrawal_root, 'reason', 'BU25 reversal test'
  ));
  IF v_reversal IS NULL THEN RAISE EXCEPTION 'withdrawal reversal was not created'; END IF;
  SELECT coalesce(sum(amount_signed), 0) INTO v_balance
  FROM public.savings_entries WHERE goal_id = v_goal;
  IF v_balance <> 200 THEN RAISE EXCEPTION 'withdraw retry/reversal or balance incorrect: %', v_balance; END IF;

  BEGIN
    PERFORM public.withdraw_savings(jsonb_build_object(
      'workspace_id', v_workspace, 'goal_id', v_goal, 'amount', '201', 'idempotency_key', 'bu25-over-withdraw'
    ));
    RAISE EXCEPTION 'withdrawal above savings balance was accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'withdrawal above savings balance was accepted' THEN RAISE; END IF;
    IF SQLERRM <> 'INSUFFICIENT_SAVINGS' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.allocate_savings(jsonb_build_object(
      'workspace_id', v_workspace, 'goal_id', v_goal, 'amount', '201', 'idempotency_key', 'bu25-deposit'
    ));
    RAISE EXCEPTION 'same key with changed amount was accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'same key with changed amount was accepted' THEN RAISE; END IF;
    IF SQLERRM <> 'IDEMPOTENCY_CONFLICT' THEN RAISE; END IF;
  END;

  SELECT count(*) INTO v_entries FROM public.list_savings_entries(jsonb_build_object(
    'workspace_id', v_workspace, 'goal_id', v_goal
  ));
  IF v_entries <> 3 THEN RAISE EXCEPTION 'savings history must contain deposit, withdrawal and reversal'; END IF;
END $$;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', true);
DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.list_savings_goals(
    jsonb_build_object('workspace_id', '11111111-aaaa-4111-8111-111111111111')
  );
  IF v_count <> 0 THEN RAISE EXCEPTION 'non-member read exposed savings goals'; END IF;
END $$;
ROLLBACK;
