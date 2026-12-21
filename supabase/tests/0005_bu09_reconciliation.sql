-- BU-09 integration smoke tests. Run after BU-06, BU-07 and BU-08 migrations/tests.
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);

DO $$
DECLARE
  v_before bigint;
  v_after bigint;
  v_count integer;
BEGIN
  SELECT balance INTO v_before
  FROM public.list_accounts(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'period_id', (SELECT period_id FROM public.transactions WHERE idempotency_key = 'bu06-opening')
  )) AS a
  WHERE a.account_id = '22222222-aaaa-4222-8222-222222222222';
  IF v_before IS NULL THEN RAISE EXCEPTION 'account balance missing'; END IF;

  PERFORM public.reconcile_account(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'period_id', (SELECT period_id FROM public.transactions WHERE idempotency_key = 'bu06-opening'),
    'expected_version', (SELECT account_version::text FROM public.list_accounts(jsonb_build_object(
      'workspace_id', '11111111-aaaa-4111-8111-111111111111',
      'period_id', (SELECT period_id FROM public.transactions WHERE idempotency_key = 'bu06-opening')
    )) AS a WHERE a.account_id = '22222222-aaaa-4222-8222-222222222222'),
    'observed_balance', (v_before + 10)::text,
    'reason', 'Cek saldo naik',
    'idempotency_key', 'bu09-up'
  ));
  SELECT balance INTO v_after
  FROM public.list_accounts(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'period_id', (SELECT period_id FROM public.transactions WHERE idempotency_key = 'bu06-opening')
  )) AS a
  WHERE a.account_id = '22222222-aaaa-4222-8222-222222222222';
  IF v_after <> v_before + 10 THEN RAISE EXCEPTION 'upward adjustment mismatch'; END IF;

  PERFORM public.reconcile_account(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'observed_balance', v_after::text,
    'reason', 'Saldo sudah sama',
    'idempotency_key', 'bu09-zero'
  ));
  SELECT count(*) INTO v_count FROM public.transactions WHERE idempotency_key = 'bu09-zero';
  IF v_count <> 0 THEN RAISE EXCEPTION 'zero adjustment created a transaction'; END IF;

  PERFORM public.reconcile_account(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'observed_balance', v_after::text,
    'reason', 'Retry saldo sama',
    'idempotency_key', 'bu09-zero'
  ));
  SELECT count(*) INTO v_count FROM public.transactions WHERE idempotency_key = 'bu09-zero';
  IF v_count <> 0 THEN RAISE EXCEPTION 'zero retry created a transaction'; END IF;
END $$;

DO $$
BEGIN
  PERFORM public.reconcile_account(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'expected_version', '1', 'observed_balance', '1',
    'reason', 'Versi lama', 'idempotency_key', 'bu09-stale'
  ));
  RAISE EXCEPTION 'stale reconciliation was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'STALE_VERSION' THEN RAISE; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', false);
DO $$
BEGIN
  PERFORM public.reconcile_account(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'observed_balance', '1', 'reason', 'Tidak boleh',
    'idempotency_key', 'bu09-outsider'
  ));
  RAISE EXCEPTION 'non-member reconciliation was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'FORBIDDEN' THEN RAISE; END IF;
END $$;
