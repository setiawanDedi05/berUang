-- BU-27: one notification per member/event, read idempotency and private preferences.
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);

DO $$
DECLARE
  v_workspace uuid := '11111111-aaaa-4111-8111-111111111111';
  v_date date;
  v_tx uuid;
  v_notification uuid;
  v_read_at timestamptz;
  v_count integer;
  v_reminder uuid;
  v_period uuid;
  v_budget uuid;
BEGIN
  SELECT (now() AT TIME ZONE w.timezone)::date INTO v_date FROM public.workspaces w WHERE w.id = v_workspace;
  SELECT transaction_id INTO v_tx FROM public.post_transaction(jsonb_build_object(
    'workspace_id', v_workspace, 'account_id', '22222222-aaaa-4222-8222-222222222222',
    'type', 'income', 'amount', '5', 'effective_date', v_date::text,
    'idempotency_key', 'bu27-notification-income', 'splits', '[]'::jsonb
  ));
  SELECT count(*) INTO v_count FROM public.notifications
  WHERE workspace_id = v_workspace AND kind = 'partner_transaction' AND local_ref = v_tx;
  IF v_count <> 1 THEN RAISE EXCEPTION 'partner event should notify one other active member, got %', v_count; END IF;

  SELECT id INTO v_budget FROM public.budgets WHERE workspace_id = v_workspace ORDER BY created_at DESC LIMIT 1;
  SELECT id INTO v_period FROM public.periods WHERE workspace_id = v_workspace AND status = 'open'
    AND v_date BETWEEN start_date AND end_date LIMIT 1;
  PERFORM public.set_notification_preference(jsonb_build_object(
    'workspace_id', v_workspace, 'kind', 'budget_threshold', 'enabled', true, 'threshold', '999999'
  ));
  PERFORM public.allocate_budget(jsonb_build_object(
    'workspace_id', v_workspace, 'period_id', v_period, 'budget_id', v_budget,
    'amount', '1', 'idempotency_key', 'bu27-budget-threshold'
  ));
  SELECT count(*) INTO v_count FROM public.notifications
  WHERE workspace_id = v_workspace AND user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    AND kind = 'budget_threshold' AND local_ref = v_budget;
  IF v_count <> 1 THEN RAISE EXCEPTION 'budget threshold event was not created once'; END IF;
  SELECT id INTO v_reminder FROM public.reminders WHERE workspace_id = v_workspace AND template->>'name' = 'Tagihan jatuh tempo';
  IF v_reminder IS NULL THEN RAISE EXCEPTION 'due reminder fixture missing'; END IF;
END $$;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
DO $$
DECLARE
  v_workspace uuid := '11111111-aaaa-4111-8111-111111111111';
  v_tx uuid;
  v_id uuid;
  v_first timestamptz;
  v_second timestamptz;
  v_count integer;
BEGIN
  SELECT id INTO v_tx FROM public.transactions WHERE idempotency_key = 'bu27-notification-income';
  SELECT notification_id INTO v_id FROM public.list_notifications(jsonb_build_object('workspace_id', v_workspace))
  WHERE local_ref = v_tx AND kind = 'partner_transaction';
  IF v_id IS NULL THEN RAISE EXCEPTION 'recipient inbox did not expose partner event'; END IF;
  PERFORM public.list_notifications(jsonb_build_object('workspace_id', v_workspace));
  SELECT count(*) INTO v_count FROM public.notifications WHERE user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' AND local_ref = (
    SELECT id FROM public.reminders WHERE template->>'name' = 'Tagihan jatuh tempo'
  ) AND kind = 'bill_due';
  IF v_count <> 1 THEN RAISE EXCEPTION 'due reminder should create one event for the active recipient, got %', v_count; END IF;
  SELECT read_at INTO v_first FROM public.mark_notification_read(jsonb_build_object(
    'workspace_id', v_workspace, 'notification_id', v_id
  ));
  PERFORM pg_sleep(0.01);
  SELECT read_at INTO v_second FROM public.mark_notification_read(jsonb_build_object(
    'workspace_id', v_workspace, 'notification_id', v_id
  ));
  IF v_first IS NULL OR v_second <> v_first THEN RAISE EXCEPTION 'read timestamp changed on retry'; END IF;
  SELECT count(*) INTO v_count FROM public.list_notifications(jsonb_build_object('workspace_id', v_workspace))
  WHERE local_ref = v_tx AND read_at = v_first;
  IF v_count <> 1 THEN RAISE EXCEPTION 'notification read state missing'; END IF;
END $$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', true);
DO $$
BEGIN
  BEGIN
    PERFORM public.list_notifications(jsonb_build_object('workspace_id', '11111111-aaaa-4111-8111-111111111111'));
    RAISE EXCEPTION 'non-member inbox read was accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'non-member inbox read was accepted' THEN RAISE; END IF;
    IF SQLERRM <> 'FORBIDDEN' THEN RAISE; END IF;
  END;
END $$;
ROLLBACK;
