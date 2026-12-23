-- BU-28 local voice items post one transaction with per-item budgets and safe replay.
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);

DO $$
DECLARE
  v_budget_a uuid;
  v_budget_b uuid;
  v_tx uuid;
  v_replay uuid;
  v_split_count integer;
  v_budget_count integer;
  v_payload jsonb;
BEGIN
  SELECT id INTO v_budget_a FROM public.budgets
  WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111' AND name = 'BU28 Struk A';
  SELECT id INTO v_budget_b FROM public.budgets
  WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111' AND name = 'BU28 Struk B';
  v_payload := jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'amount', '7', 'effective_date', '2026-12-20', 'idempotency_key', 'bu28-voice-multi',
    'items', jsonb_build_array(
      jsonb_build_object('label', 'Indomie goreng', 'amount', '3', 'budget_id', v_budget_a),
      jsonb_build_object('label', 'Minyak goreng', 'amount', '4', 'budget_id', v_budget_b)
    )
  );
  SELECT transaction_id INTO v_tx FROM public.post_voice_transaction(v_payload);
  SELECT transaction_id INTO v_replay FROM public.post_voice_transaction(v_payload);
  IF v_tx IS NULL OR v_replay <> v_tx THEN RAISE EXCEPTION 'voice retry did not return original transaction'; END IF;
  SELECT count(*), count(DISTINCT budget_id) INTO v_split_count, v_budget_count
  FROM public.transaction_splits WHERE transaction_id = v_tx;
  IF v_split_count <> 2 OR v_budget_count <> 2 THEN RAISE EXCEPTION 'voice items or budgets were not saved per line'; END IF;
  IF (SELECT amount FROM public.transactions WHERE id = v_tx) <> 7 THEN RAISE EXCEPTION 'voice item total differs from transaction total'; END IF;
END $$;

DO $$
DECLARE
  v_tx uuid;
  v_unbudgeted_count integer;
BEGIN
  SELECT transaction_id INTO v_tx FROM public.post_voice_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'amount', '5', 'effective_date', '2026-12-20', 'idempotency_key', 'bu28-voice-no-budget',
    'items', jsonb_build_array(jsonb_build_object('label', 'Produk tanpa budget', 'amount', '5', 'budget_id', NULL))
  ));
  SELECT count(*) INTO v_unbudgeted_count FROM public.transaction_splits
  WHERE transaction_id = v_tx AND item_name = 'Produk tanpa budget' AND budget_id IS NULL AND category_id IS NULL;
  IF v_tx IS NULL OR v_unbudgeted_count <> 1 THEN RAISE EXCEPTION 'voice item without a budget was not retained'; END IF;
END $$;

DO $$
BEGIN
  PERFORM public.post_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'expense', 'amount', '5', 'effective_date', '2026-12-20', 'idempotency_key', 'bu28-manual-no-budget-item',
    'splits', jsonb_build_array(jsonb_build_object('category_id', NULL, 'budget_id', NULL, 'item_name', 'Produk manual', 'amount', '5'))
  ));
  RAISE EXCEPTION 'manual unbudgeted item bypassed voice validation';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'INVALID_SPLIT' THEN RAISE; END IF;
END $$;

DO $$
DECLARE
  v_budget uuid;
BEGIN
  SELECT id INTO v_budget FROM public.budgets
  WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111' AND name = 'BU28 Struk A';
  PERFORM public.post_voice_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'amount', '2', 'effective_date', '2026-12-20', 'idempotency_key', 'bu28-voice-mismatch',
    'items', jsonb_build_array(jsonb_build_object('label', 'Roti', 'amount', '1', 'budget_id', v_budget))
  ));
  RAISE EXCEPTION 'voice total mismatch was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'INVALID_SPLIT' THEN RAISE; END IF;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE idempotency_key = 'bu28-voice-mismatch') THEN
    RAISE EXCEPTION 'voice total mismatch wrote a transaction';
  END IF;
END $$;

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM information_schema.role_table_grants
  WHERE table_schema = 'public' AND table_name = 'voice_post_requests'
    AND grantee = 'authenticated' AND privilege_type = 'INSERT';
  IF v_count <> 0 THEN RAISE EXCEPTION 'authenticated can open multi-item posting allowance'; END IF;
END $$;
