-- BU-10 integration smoke tests. Run after BU-06 through BU-09 migrations/tests.
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.v_periods
  WHERE workspace_id = '11111111-aaaa-4111-8111-111111111111';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'expected one visible BU-10 period, got %', v_count;
  END IF;

END $$;

INSERT INTO public.workspaces (id, owner_id, type, name)
VALUES ('55555555-aaaa-4555-8555-555555555555', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'shared', 'BU10 Period Test')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.memberships (workspace_id, user_id, role, status)
VALUES ('55555555-aaaa-4555-8555-555555555555', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner', 'active')
ON CONFLICT (workspace_id, user_id) DO NOTHING;

DO $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_period_id uuid;
BEGIN
  INSERT INTO public.periods (workspace_id, start_date, end_date)
  VALUES ('55555555-aaaa-4555-8555-555555555555', v_today - 60, v_today - 31);

  SELECT period_id INTO v_period_id
  FROM public.define_period(jsonb_build_object(
    'workspace_id', '55555555-aaaa-4555-8555-555555555555',
    'start_date', (v_today - 30)::text,
    'end_date', (v_today - 1)::text
  ));
  IF v_period_id IS NULL THEN RAISE EXCEPTION 'period after end date was not created'; END IF;

  PERFORM public.define_period(jsonb_build_object(
    'workspace_id', '55555555-aaaa-4555-8555-555555555555',
    'start_date', (v_today - 30)::text,
    'end_date', (v_today - 1)::text
  ));
  RAISE EXCEPTION 'one-day overlap was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'PERIOD_OVERLAP' THEN RAISE; END IF;
END $$;

DO $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_period_id uuid;
  v_active_period_id uuid;
  v_copied_count integer;
  v_copied_balance bigint;
BEGIN
  INSERT INTO public.periods (workspace_id, start_date, end_date)
  VALUES ('55555555-aaaa-4555-8555-555555555555', v_today, v_today + 30)
  RETURNING id INTO v_active_period_id;
  INSERT INTO public.accounts (workspace_id, period_id, name, type)
  VALUES ('55555555-aaaa-4555-8555-555555555555', v_active_period_id, 'Kas aktif', 'cash');

  SELECT period_id INTO v_period_id FROM public.define_period(jsonb_build_object(
    'workspace_id', '55555555-aaaa-4555-8555-555555555555',
    'start_date', (v_today + 31)::text,
    'end_date', (v_today + 60)::text
  ));
  IF v_period_id IS NULL THEN RAISE EXCEPTION 'next period during active period was not created'; END IF;
  SELECT count(*), coalesce(sum(le.amount_signed), 0)::bigint
  INTO v_copied_count, v_copied_balance
  FROM public.accounts AS a
  LEFT JOIN public.ledger_entries AS le ON le.account_id = a.id
  WHERE a.workspace_id = '55555555-aaaa-4555-8555-555555555555'
    AND a.period_id = v_period_id AND a.name = 'Kas aktif';
  IF v_copied_count <> 1 OR v_copied_balance <> 0 THEN
    RAISE EXCEPTION 'period account setup was not copied with a zero balance';
  END IF;
  BEGIN
    PERFORM public.post_transaction(jsonb_build_object(
      'workspace_id', '55555555-aaaa-4555-8555-555555555555',
      'type', 'opening',
      'account_id', (SELECT id FROM public.accounts WHERE period_id = v_active_period_id AND name = 'Kas aktif'),
      'amount', '1',
      'effective_date', (v_today + 31)::text,
      'idempotency_key', 'bu10-wrong-period-account'
    ));
    RAISE EXCEPTION 'cross-period account posting was accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'ACCOUNT_PERIOD_MISMATCH' THEN RAISE; END IF;
  END;
END $$;

-- A future coverage fixture lets the posting test exercise an assigned period
-- independently from the active-period setup scenario above.
INSERT INTO public.periods (workspace_id, start_date, end_date)
VALUES ('11111111-aaaa-4111-8111-111111111111', '2027-01-01', '2027-02-28')
ON CONFLICT (workspace_id, start_date, end_date) DO NOTHING;

INSERT INTO public.accounts (id, workspace_id, period_id, name, type)
SELECT '77777777-aaaa-4777-8777-777777777777', p.workspace_id, p.id, 'Kas periode depan', 'cash'
FROM public.periods AS p
WHERE p.workspace_id = '11111111-aaaa-4111-8111-111111111111'
  AND p.start_date = '2027-01-01' AND p.end_date = '2027-02-28'
ON CONFLICT (id) DO NOTHING;

SELECT * FROM public.post_transaction(jsonb_build_object(
  'workspace_id', '11111111-aaaa-4111-8111-111111111111',
  'account_id', '77777777-aaaa-4777-8777-777777777777',
  'type', 'income',
  'amount', '1',
  'effective_date', '2027-01-15',
  'idempotency_key', 'bu10-covered-date',
  'splits', jsonb_build_array(jsonb_build_object(
    'category_id', '44444444-aaaa-4444-8444-444444444444',
    'budget_id', NULL,
    'amount', '1'
  ))
));

SELECT * FROM public.post_transaction(jsonb_build_object(
  'workspace_id', '11111111-aaaa-4111-8111-111111111111',
  'account_id', '77777777-aaaa-4777-8777-777777777777',
  'type', 'opening',
  'amount', '100',
  'effective_date', '2027-01-01',
  'idempotency_key', 'bu10-future-opening'
));

DO $$
BEGIN
  PERFORM public.post_transaction(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'income',
    'amount', '1',
    'effective_date', '2027-03-01',
    'idempotency_key', 'bu10-uncovered-date',
    'splits', jsonb_build_array(jsonb_build_object(
      'category_id', '44444444-aaaa-4444-8444-444444444444',
      'budget_id', NULL,
      'amount', '1'
    ))
  ));
  RAISE EXCEPTION 'transaction outside a period was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'PERIOD_NOT_FOUND' THEN RAISE; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', false);
DO $$
BEGIN
  PERFORM public.define_period(jsonb_build_object(
    'workspace_id', '11111111-aaaa-4111-8111-111111111111',
    'start_date', '2027-03-01',
    'end_date', '2027-03-31'
  ));
  RAISE EXCEPTION 'non-owner period creation was accepted';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'FORBIDDEN' THEN RAISE; END IF;
END $$;

DO $$
DECLARE
  v_is_exclusion boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.periods'::regclass
      AND conname = 'periods_no_overlap'
      AND contype = 'x'
  ) INTO v_is_exclusion;
  IF NOT v_is_exclusion THEN
    RAISE EXCEPTION 'period overlap exclusion constraint is missing';
  END IF;
END $$;
