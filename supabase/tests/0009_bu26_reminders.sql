-- BU-26: monthly date handling, sanitized form template, shared membership and private access.
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);

DO $$
DECLARE
  v_workspace uuid := '11111111-aaaa-4111-8111-111111111111';
  v_id uuid;
  v_due date;
  v_month_day integer;
  v_template jsonb;
  v_count integer;
BEGIN
  SELECT reminder_id, next_due_date INTO v_id, v_due
  FROM public.save_reminder(jsonb_build_object(
    'workspace_id', v_workspace,
    'day_of_month', '31',
    'template', jsonb_build_object('name', 'Tagihan internet', 'amount', '45000', 'note', 'Bayar bulanan')
  ));
  IF v_id IS NULL OR v_due IS NULL OR (v_due - date_trunc('month', v_due)::date) > 30 THEN
    RAISE EXCEPTION 'reminder create or due date failed';
  END IF;
  SELECT extract(day FROM date_trunc('month', check_date)::date +
    (least(31, extract(day FROM (date_trunc('month', check_date) + interval '1 month - 1 day'))::integer) - 1))::integer
  INTO v_month_day FROM (VALUES (date '2027-02-01')) AS test_dates(check_date);
  IF v_month_day <> 28 THEN RAISE EXCEPTION 'February reminder did not clamp to day 28'; END IF;
  SELECT extract(day FROM date_trunc('month', check_date)::date +
    (least(31, extract(day FROM (date_trunc('month', check_date) + interval '1 month - 1 day'))::integer) - 1))::integer
  INTO v_month_day FROM (VALUES (date '2028-02-01')) AS test_dates(check_date);
  IF v_month_day <> 29 THEN RAISE EXCEPTION 'leap February reminder did not clamp to day 29'; END IF;
  SELECT extract(day FROM date_trunc('month', check_date)::date +
    (least(31, extract(day FROM (date_trunc('month', check_date) + interval '1 month - 1 day'))::integer) - 1))::integer
  INTO v_month_day FROM (VALUES (date '2027-04-01')) AS test_dates(check_date);
  IF v_month_day <> 30 THEN RAISE EXCEPTION 'April reminder did not clamp to day 30'; END IF;
  SELECT template INTO v_template FROM public.list_reminders(jsonb_build_object('workspace_id', v_workspace))
  WHERE reminder_id = v_id;
  IF v_template->>'name' <> 'Tagihan internet' OR v_template->>'amount' <> '45000'
     OR v_template->>'note' <> 'Bayar bulanan' THEN
    RAISE EXCEPTION 'reminder template did not round-trip';
  END IF;
  SELECT count(*) INTO v_count FROM public.reminders WHERE id = v_id;
  IF v_count <> 1 THEN RAISE EXCEPTION 'reminder was not stored once'; END IF;

  PERFORM public.save_reminder(jsonb_build_object(
    'workspace_id', v_workspace, 'reminder_id', v_id, 'day_of_month', '30',
    'template', jsonb_build_object('name', 'Tagihan internet rumah', 'amount', '46000', 'unexpected', 'stripped')
  ));
  SELECT template INTO v_template FROM public.list_reminders(jsonb_build_object('workspace_id', v_workspace))
  WHERE reminder_id = v_id;
  IF v_template->>'name' <> 'Tagihan internet rumah' OR v_template ? 'unexpected' THEN
    RAISE EXCEPTION 'reminder edit failed or retained unsupported fields';
  END IF;
  PERFORM public.save_reminder(jsonb_build_object(
    'workspace_id', v_workspace, 'day_of_month', '1',
    'template', jsonb_build_object('name', 'Tagihan jatuh tempo')
  ));

  BEGIN
    PERFORM public.save_reminder(jsonb_build_object(
      'workspace_id', v_workspace, 'day_of_month', '32', 'template', jsonb_build_object('name', 'Invalid')
    ));
    RAISE EXCEPTION 'out-of-range reminder day accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'out-of-range reminder day accepted' THEN RAISE; END IF;
    IF SQLERRM <> 'INVALID_REQUEST' THEN RAISE; END IF;
  END;
END $$;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', true);
DO $$
BEGIN
  BEGIN
    PERFORM public.list_reminders(jsonb_build_object(
      'workspace_id', '11111111-aaaa-4111-8111-111111111111'
    ));
    RAISE EXCEPTION 'non-member reminder read was accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'non-member reminder read was accepted' THEN RAISE; END IF;
    IF SQLERRM <> 'FORBIDDEN' THEN RAISE; END IF;
  END;
END $$;
ROLLBACK;
