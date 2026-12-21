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
BEGIN
  INSERT INTO public.periods (workspace_id, start_date, end_date)
  VALUES ('55555555-aaaa-4555-8555-555555555555', v_today, v_today + 30);

  SELECT period_id INTO v_period_id FROM public.define_period(jsonb_build_object(
    'workspace_id', '55555555-aaaa-4555-8555-555555555555',
    'start_date', (v_today + 31)::text,
    'end_date', (v_today + 60)::text
  ));
  IF v_period_id IS NULL THEN RAISE EXCEPTION 'next period during active period was not created'; END IF;
END $$;

-- A future coverage fixture lets the posting test exercise an assigned period
-- independently from the active-period setup scenario above.
INSERT INTO public.periods (workspace_id, start_date, end_date)
VALUES ('11111111-aaaa-4111-8111-111111111111', '2027-01-01', '2027-02-28')
ON CONFLICT (workspace_id, start_date, end_date) DO NOTHING;

SELECT * FROM public.post_transaction(jsonb_build_object(
  'workspace_id', '11111111-aaaa-4111-8111-111111111111',
  'account_id', '22222222-aaaa-4222-8222-222222222222',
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
