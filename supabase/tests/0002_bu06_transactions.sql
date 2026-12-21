-- BU-06 integration smoke tests. Run after all migrations on a disposable database.
\set ON_ERROR_STOP on

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner@example.test', '{"display_name":"Owner"}'::jsonb),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'member@example.test', '{"display_name":"Member"}'::jsonb),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'outsider@example.test', '{"display_name":"Outsider"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.workspaces (id, owner_id, type, name)
VALUES ('11111111-aaaa-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'shared', 'BU06 Test')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.memberships (workspace_id, user_id, role, status)
VALUES
  ('11111111-aaaa-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner', 'active'),
  ('11111111-aaaa-4111-8111-111111111111', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'member', 'active')
ON CONFLICT (workspace_id, user_id) DO NOTHING;

INSERT INTO public.periods (workspace_id, start_date, end_date)
VALUES ('11111111-aaaa-4111-8111-111111111111', '2026-12-01', '2026-12-31')
ON CONFLICT (workspace_id, start_date, end_date) DO NOTHING;

INSERT INTO public.accounts (id, workspace_id, period_id, name, type)
SELECT fixture.account_id, '11111111-aaaa-4111-8111-111111111111', p.id,
       fixture.name, 'cash'
FROM public.periods AS p
CROSS JOIN (VALUES
  ('22222222-aaaa-4222-8222-222222222222'::uuid, 'Kas utama'),
  ('33333333-aaaa-4333-8333-333333333333'::uuid, 'Kas race')
) AS fixture(account_id, name)
WHERE p.workspace_id = '11111111-aaaa-4111-8111-111111111111'
  AND p.start_date = '2026-12-01' AND p.end_date = '2026-12-31'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.categories (id, workspace_id, name)
VALUES
  ('44444444-aaaa-4444-8444-444444444444', '11111111-aaaa-4111-8111-111111111111', 'Makanan'),
  ('55555555-aaaa-4555-8555-555555555555', '11111111-aaaa-4111-8111-111111111111', 'Minuman')
ON CONFLICT (id) DO NOTHING;

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);

SELECT * FROM public.post_transaction(jsonb_build_object(
  'workspace_id', '11111111-aaaa-4111-8111-111111111111',
  'account_id', '22222222-aaaa-4222-8222-222222222222',
  'type', 'opening', 'amount', '100', 'effective_date', '2026-12-20',
  'idempotency_key', 'bu06-opening', 'splits', '[]'::jsonb
));

SELECT * FROM public.post_transaction(jsonb_build_object(
  'workspace_id', '11111111-aaaa-4111-8111-111111111111',
  'account_id', '22222222-aaaa-4222-8222-222222222222',
  'type', 'income', 'amount', '50', 'effective_date', '2026-12-20',
  'idempotency_key', 'bu06-income', 'note', 'Bonus',
  'splits', jsonb_build_array(jsonb_build_object(
    'category_id', '44444444-aaaa-4444-8444-444444444444', 'budget_id', NULL, 'amount', '50'
  ))
));

SELECT * FROM public.post_transaction(jsonb_build_object(
  'workspace_id', '11111111-aaaa-4111-8111-111111111111',
  'account_id', '22222222-aaaa-4222-8222-222222222222',
  'type', 'expense', 'amount', '80', 'effective_date', '2026-12-20',
  'idempotency_key', 'bu06-expense', 'note', 'Makan bersama',
  'splits', jsonb_build_array(
    jsonb_build_object('category_id', '44444444-aaaa-4444-8444-444444444444', 'budget_id', NULL, 'amount', '30'),
    jsonb_build_object('category_id', '55555555-aaaa-4555-8555-555555555555', 'budget_id', NULL, 'amount', '50')
  )
));

DO $$
DECLARE
  v_count integer;
  v_note text;
  v_split_count integer;
BEGIN
  PERFORM public.post_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'expense', 'amount', '80', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu06-expense', 'splits', jsonb_build_array(
      jsonb_build_object('category_id', '44444444-aaaa-4444-8444-444444444444', 'budget_id', NULL, 'amount', '80')
    )
  ));
  SELECT count(*) INTO v_count FROM public.transactions WHERE idempotency_key = 'bu06-expense';
  IF v_count <> 1 THEN RAISE EXCEPTION 'retry duplicated transaction'; END IF;

  SELECT gt.note, jsonb_array_length(gt.splits)
  INTO v_note, v_split_count
  FROM public.get_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'transaction_id', (SELECT id FROM public.transactions WHERE idempotency_key = 'bu06-expense')
  )) AS gt;
  IF v_note <> 'Makan bersama' OR v_split_count <> 2 THEN
    RAISE EXCEPTION 'detail transaction mismatch';
  END IF;
END $$;

DO $$
BEGIN
  PERFORM public.post_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'expense', 'amount', '9223372036854775808', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu06-overflow', 'splits', jsonb_build_array(
      jsonb_build_object('category_id', '44444444-aaaa-4444-8444-444444444444', 'budget_id', NULL, 'amount', '9223372036854775808')
    )
  ));
  RAISE EXCEPTION 'overflow was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'INVALID_AMOUNT' THEN RAISE; END IF;
END $$;

DO $$
BEGIN
  PERFORM public.post_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'expense', 'amount', '71', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu06-insufficient', 'splits', jsonb_build_array(
      jsonb_build_object('category_id', '44444444-aaaa-4444-8444-444444444444', 'budget_id', NULL, 'amount', '71')
    )
  ));
  RAISE EXCEPTION 'insufficient funds was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'INSUFFICIENT_FUNDS' THEN RAISE; END IF;
END $$;

SELECT * FROM public.save_category(jsonb_build_object(
  'workspace_id', '11111111-aaaa-4111-8111-111111111111',
  'category_id', '44444444-aaaa-4444-8444-444444444444', 'name', 'Makanan diperbarui'
));

SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', false);
SELECT * FROM public.save_category(jsonb_build_object(
  'workspace_id', '11111111-aaaa-4111-8111-111111111111', 'name', 'Transportasi'
));

DO $$
BEGIN
  PERFORM public.post_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'income', 'amount', '1', 'effective_date', '2026-12-20',
    'idempotency_key', 'bu06-member-income', 'splits', jsonb_build_array(
      jsonb_build_object('category_id', '44444444-aaaa-4444-8444-444444444444', 'budget_id', NULL, 'amount', '1')
    )
  ));
END $$;

SELECT set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', false);
DO $$
BEGIN
  PERFORM public.save_category(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111', 'name', 'Tidak boleh'
  ));
  RAISE EXCEPTION 'non-member category write was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'FORBIDDEN' THEN RAISE; END IF;
END $$;
