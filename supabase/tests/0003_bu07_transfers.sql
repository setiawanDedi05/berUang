-- BU-07 integration smoke tests. Run after 0002_bu06_transactions.sql.
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);

SELECT * FROM public.transfer_accounts(jsonb_build_object(
  'workspace_id', '11111111-aaaa-4111-8111-111111111111',
  'source_account_id', '22222222-aaaa-4222-8222-222222222222',
  'destination_account_id', '33333333-aaaa-4333-8333-333333333333',
  'amount', '30', 'effective_date', '2026-12-20',
  'idempotency_key', 'bu07-transfer'
));

DO $$
DECLARE
  v_source bigint;
  v_destination bigint;
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.transactions
  WHERE idempotency_key = 'bu07-transfer';
  IF v_count <> 1 THEN RAISE EXCEPTION 'transfer was not created once'; END IF;

  SELECT coalesce(sum(le.amount_signed), 0)::bigint INTO v_source
  FROM public.ledger_entries AS le
  WHERE le.account_id = '22222222-aaaa-4222-8222-222222222222';
  SELECT coalesce(sum(le.amount_signed), 0)::bigint INTO v_destination
  FROM public.ledger_entries AS le
  WHERE le.account_id = '33333333-aaaa-4333-8333-333333333333';
  IF v_source <> 40 OR v_destination <> 130 THEN
    RAISE EXCEPTION 'transfer balances mismatch: % / %', v_source, v_destination;
  END IF;

  PERFORM public.transfer_accounts(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'source_account_id', '22222222-aaaa-4222-8222-222222222222',
    'destination_account_id', '33333333-aaaa-4333-8333-333333333333',
    'amount', '30', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu07-transfer'
  ));
  SELECT count(*) INTO v_count
  FROM public.transactions
  WHERE idempotency_key = 'bu07-transfer';
  IF v_count <> 1 THEN RAISE EXCEPTION 'transfer retry duplicated transaction'; END IF;
END $$;

DO $$
BEGIN
  PERFORM public.transfer_accounts(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'source_account_id', '22222222-aaaa-4222-8222-222222222222',
    'destination_account_id', '22222222-aaaa-4222-8222-222222222222',
    'amount', '1', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu07-same-account'
  ));
  RAISE EXCEPTION 'same-account transfer was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'INVALID_REQUEST' THEN RAISE; END IF;
END $$;

DO $$
BEGIN
  PERFORM public.transfer_accounts(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'source_account_id', '22222222-aaaa-4222-8222-222222222222',
    'destination_account_id', '33333333-aaaa-4333-8333-333333333333',
    'amount', '41', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu07-insufficient'
  ));
  RAISE EXCEPTION 'insufficient transfer was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'INSUFFICIENT_FUNDS' THEN RAISE; END IF;
END $$;

INSERT INTO public.workspaces (id, owner_id, type, name)
VALUES ('55555555-aaaa-4555-8555-555555555555', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'shared', 'BU07 Foreign')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.memberships (workspace_id, user_id, role, status)
VALUES ('55555555-aaaa-4555-8555-555555555555', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner', 'active')
ON CONFLICT (workspace_id, user_id) DO NOTHING;
INSERT INTO public.accounts (id, workspace_id, name, type)
VALUES ('66666666-aaaa-4666-8666-666666666666', '55555555-aaaa-4555-8555-555555555555', 'Rekening asing', 'cash')
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  PERFORM public.transfer_accounts(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'source_account_id', '22222222-aaaa-4222-8222-222222222222',
    'destination_account_id', '66666666-aaaa-4666-8666-666666666666',
    'amount', '1', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu07-foreign-account'
  ));
  RAISE EXCEPTION 'foreign-account transfer was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'INVALID_REQUEST' THEN RAISE; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub', 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx', false);
DO $$
BEGIN
  PERFORM public.transfer_accounts(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'source_account_id', '22222222-aaaa-4222-8222-222222222222',
    'destination_account_id', '33333333-aaaa-4333-8333-333333333333',
    'amount', '1', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu07-outsider'
  ));
  RAISE EXCEPTION 'non-member transfer was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'FORBIDDEN' THEN RAISE; END IF;
END $$;
