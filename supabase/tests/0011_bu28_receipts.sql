-- BU-28 receipt review, per-item budget mapping, atomic posting and replay.
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);

DO $$
DECLARE
  v_budget_a uuid;
  v_budget_b uuid;
  v_tx uuid;
  v_replay uuid;
  v_receipt_count integer;
  v_item_count integer;
  v_total bigint;
  v_payload jsonb;
BEGIN
  SELECT budget_id INTO v_budget_a FROM public.save_budget(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111', 'name', 'BU28 Struk A', 'rollover_rule', 'carry'
  ));
  SELECT budget_id INTO v_budget_b FROM public.save_budget(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111', 'name', 'BU28 Struk B', 'rollover_rule', 'carry'
  ));
  v_payload := jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'expense', 'amount', '3', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu28-receipt-one',
    'splits', jsonb_build_array(
      jsonb_build_object('category_id', NULL, 'budget_id', v_budget_a, 'item_name', 'Susu', 'amount', '1'),
      jsonb_build_object('category_id', NULL, 'budget_id', v_budget_b, 'item_name', 'Roti', 'amount', '2')
    ),
    'receipt', jsonb_build_object(
      'confirmed', true, 'merchant', 'Toko Uji',
      'items', jsonb_build_array(
        jsonb_build_object('label', 'Susu', 'quantity', '1', 'amount', '1', 'budget_id', v_budget_a),
        jsonb_build_object('label', 'Roti', 'quantity', '2.000', 'amount', '2', 'budget_id', v_budget_b)
      )
    )
  );
  SELECT transaction_id INTO v_tx FROM public.post_receipt_transaction(v_payload);
  SELECT transaction_id INTO v_replay FROM public.post_receipt_transaction(v_payload);
  IF v_tx IS NULL OR v_replay <> v_tx THEN RAISE EXCEPTION 'receipt retry did not return original transaction'; END IF;
  SELECT count(*) INTO v_receipt_count FROM public.receipts WHERE transaction_id = v_tx;
  SELECT count(*), sum(amount) INTO v_item_count, v_total FROM public.receipt_items WHERE receipt_id = v_tx;
  IF v_receipt_count <> 1 OR v_item_count <> 2 OR v_total <> 3 THEN RAISE EXCEPTION 'receipt rows were not stored once'; END IF;
  IF (SELECT count(DISTINCT budget_id) FROM public.receipt_items WHERE receipt_id = v_tx) <> 2 THEN
    RAISE EXCEPTION 'receipt item budgets were not preserved';
  END IF;
  IF (SELECT jsonb_array_length(items) FROM public.get_receipt(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111', 'receipt_id', v_tx
  ))) <> 2 THEN RAISE EXCEPTION 'receipt read RPC omitted items'; END IF;
END $$;

DO $$
DECLARE
  v_budget_a uuid;
  v_budget_b uuid;
BEGIN
  SELECT id INTO v_budget_a FROM public.budgets
    WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111' AND name = 'BU28 Struk A';
  SELECT id INTO v_budget_b FROM public.budgets
    WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111' AND name = 'BU28 Struk B';
  PERFORM public.post_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'expense', 'amount', '3', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu28-manual-multiple-budget',
    'splits', jsonb_build_array(
      jsonb_build_object('category_id', NULL, 'budget_id', v_budget_a, 'amount', '1'),
      jsonb_build_object('category_id', NULL, 'budget_id', v_budget_b, 'amount', '2')
    )
  ));
  RAISE EXCEPTION 'manual expense with multiple budgets was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'INVALID_SPLIT' THEN RAISE; END IF;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE idempotency_key = 'bu28-manual-multiple-budget') THEN
    RAISE EXCEPTION 'rejected manual split still wrote a transaction';
  END IF;
END $$;

DO $$
DECLARE
  v_budget uuid;
BEGIN
  SELECT id INTO v_budget FROM public.budgets
  WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111' AND name = 'BU28 Struk A';
  PERFORM public.post_receipt_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'expense', 'amount', '4', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu28-receipt-invalid-total',
    'splits', jsonb_build_array(jsonb_build_object('budget_id', v_budget, 'item_name', 'Apel', 'amount', '3')),
    'receipt', jsonb_build_object('confirmed', true, 'items', jsonb_build_array(
      jsonb_build_object('label', 'Apel', 'quantity', '1', 'amount', '3', 'budget_id', v_budget)
    ))
  ));
  RAISE EXCEPTION 'mismatched receipt total was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'INVALID_RECEIPT' THEN RAISE; END IF;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE idempotency_key = 'bu28-receipt-invalid-total') THEN
    RAISE EXCEPTION 'invalid receipt wrote a transaction';
  END IF;
END $$;

DO $$
DECLARE
  v_tx uuid;
  v_budget uuid;
BEGIN
  SELECT id INTO v_budget FROM public.budgets
  WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111' AND name = 'BU28 Struk A';
  SELECT transaction_id INTO v_tx FROM public.post_receipt_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'expense', 'amount', '1', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu28-receipt-one',
    'splits', jsonb_build_array(jsonb_build_object('budget_id', v_budget, 'item_name', 'Ubah', 'amount', '1')),
    'receipt', jsonb_build_object('confirmed', true, 'items', jsonb_build_array(
      jsonb_build_object('label', 'Ubah', 'quantity', '1', 'amount', '1', 'budget_id', v_budget)
    ))
  ));
  RAISE EXCEPTION 'different replay payload was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'IDEMPOTENCY_CONFLICT' THEN RAISE; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', false);
DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.get_receipt(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'receipt_id', (SELECT transaction_id FROM public.receipts WHERE request_fingerprint IS NOT NULL LIMIT 1)
  ));
  IF v_count <> 0 THEN RAISE EXCEPTION 'non-member read receipt'; END IF;
END $$;
