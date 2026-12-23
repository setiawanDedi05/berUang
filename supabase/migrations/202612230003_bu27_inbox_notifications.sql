-- BU-27: private inbox rows, idempotent event fanout and self-owned preferences.
ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS threshold bigint CHECK (threshold IS NULL OR threshold > 0);
ALTER TABLE public.notification_preferences DROP CONSTRAINT IF EXISTS notification_preferences_kind_check;
ALTER TABLE public.notification_preferences ADD CONSTRAINT notification_preferences_kind_check
  CHECK (kind IN ('partner_transaction', 'budget_threshold', 'bill_due'));

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('partner_transaction', 'budget_threshold', 'bill_due')),
  event_key text NOT NULL CHECK (char_length(event_key) BETWEEN 1 AND 200),
  local_ref uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (user_id, event_key)
);
CREATE INDEX notifications_inbox_idx ON public.notifications(user_id, workspace_id, occurred_at DESC, id DESC);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.notifications TO authenticated;
CREATE POLICY notifications_self_read ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.is_active_workspace_member(workspace_id));

CREATE OR REPLACE FUNCTION public.enqueue_partner_transaction_inbox()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'active' AND NEW.type IN ('income', 'expense', 'transfer')
     AND EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = NEW.workspace_id AND w.type = 'shared' AND w.archived_at IS NULL) THEN
    INSERT INTO public.notifications(workspace_id, user_id, kind, event_key, local_ref)
    SELECT NEW.workspace_id, m.user_id, 'partner_transaction', 'transaction:' || NEW.id::text, NEW.id
    FROM public.memberships m
    WHERE m.workspace_id = NEW.workspace_id AND m.status = 'active' AND m.user_id IS DISTINCT FROM NEW.created_by
    ON CONFLICT (user_id, event_key) DO NOTHING;
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS transactions_enqueue_partner_inbox ON public.transactions;
CREATE TRIGGER transactions_enqueue_partner_inbox AFTER INSERT ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.enqueue_partner_transaction_inbox();

CREATE OR REPLACE FUNCTION public.enqueue_budget_threshold_inbox()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_balance bigint;
BEGIN
  IF NEW.kind NOT IN ('spend', 'allocation', 'transfer_in', 'transfer_out') THEN RETURN NEW; END IF;
  SELECT coalesce(sum(be.amount_signed), 0)::bigint INTO v_balance
  FROM public.budget_entries be WHERE be.workspace_id = NEW.workspace_id AND be.budget_id = NEW.budget_id AND be.period_id = NEW.period_id;
  IF v_balance <= 0 THEN RETURN NEW; END IF;
  INSERT INTO public.notifications(workspace_id, user_id, kind, event_key, local_ref)
  SELECT NEW.workspace_id, pref.user_id, 'budget_threshold',
    'budget:' || NEW.budget_id::text || ':' || NEW.period_id::text || ':' || pref.version::text,
    NEW.budget_id
  FROM public.notification_preferences pref
  JOIN public.memberships m ON m.workspace_id = pref.workspace_id AND m.user_id = pref.user_id AND m.status = 'active'
  WHERE pref.workspace_id = NEW.workspace_id AND pref.kind = 'budget_threshold'
    AND pref.enabled AND pref.threshold IS NOT NULL AND v_balance <= pref.threshold
  ON CONFLICT (user_id, event_key) DO NOTHING;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS budget_entries_enqueue_threshold_inbox ON public.budget_entries;
CREATE TRIGGER budget_entries_enqueue_threshold_inbox AFTER INSERT ON public.budget_entries
FOR EACH ROW EXECUTE FUNCTION public.enqueue_budget_threshold_inbox();

CREATE OR REPLACE FUNCTION public.materialize_due_reminder_notifications(p_request jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_today date;
  v_month text;
  v_count integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT (now() AT TIME ZONE w.timezone)::date INTO v_today FROM public.workspaces w
  WHERE w.id = v_workspace AND w.archived_at IS NULL;
  IF v_today IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  v_month := to_char(v_today, 'YYYY-MM');
  INSERT INTO public.notifications(workspace_id, user_id, kind, event_key, local_ref, occurred_at)
  SELECT v_workspace, m.user_id, 'bill_due', 'bill:' || r.id::text || ':' || v_month, r.id, now()
  FROM public.reminders r
  JOIN public.memberships m ON m.workspace_id = r.workspace_id AND m.status = 'active'
  LEFT JOIN public.notification_preferences pref
    ON pref.user_id = m.user_id AND pref.workspace_id = v_workspace AND pref.kind = 'bill_due'
  WHERE r.workspace_id = v_workspace
    AND coalesce(pref.enabled, true)
    AND least(r.day_of_month, extract(day FROM (date_trunc('month', v_today) + interval '1 month - 1 day'))::integer)
      <= extract(day FROM v_today)::integer
  ON CONFLICT (user_id, event_key) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END; $$;

CREATE OR REPLACE FUNCTION public.list_notifications(p_request jsonb)
RETURNS TABLE(notification_id uuid, kind text, occurred_at timestamptz, local_ref uuid, read_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  PERFORM public.materialize_due_reminder_notifications(jsonb_build_object('workspace_id', v_workspace));
  RETURN QUERY SELECT n.id, n.kind, n.occurred_at, n.local_ref, n.read_at
  FROM public.notifications n WHERE n.workspace_id = v_workspace AND n.user_id = auth.uid()
  ORDER BY n.occurred_at DESC, n.id DESC
  LIMIT least(greatest(coalesce(nullif(p_request->>'limit', '')::integer, 50), 1), 100);
END; $$;

CREATE OR REPLACE FUNCTION public.mark_notification_read(p_request jsonb)
RETURNS TABLE(notification_id uuid, read_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_id uuid := nullif(p_request->>'notification_id', '')::uuid;
  v_read_at timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.notifications n SET read_at = coalesce(n.read_at, now())
  WHERE n.id = v_id AND n.workspace_id = v_workspace AND n.user_id = auth.uid()
  RETURNING n.read_at INTO v_read_at;
  IF v_read_at IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  RETURN QUERY SELECT v_id, v_read_at;
END; $$;

DROP FUNCTION IF EXISTS public.get_notification_preferences(jsonb);
CREATE FUNCTION public.get_notification_preferences(p_request jsonb)
RETURNS TABLE(kind text, enabled boolean, version bigint, threshold bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  RETURN QUERY SELECT kinds.kind,
    coalesce(p.enabled, kinds.default_enabled), coalesce(p.version, 0::bigint), p.threshold
  FROM (VALUES ('partner_transaction'::text, false), ('budget_threshold'::text, false), ('bill_due'::text, true)) kinds(kind, default_enabled)
  LEFT JOIN public.notification_preferences p ON p.user_id = auth.uid() AND p.workspace_id = v_workspace AND p.kind = kinds.kind;
END; $$;

CREATE OR REPLACE FUNCTION public.set_notification_preference(p_request jsonb)
RETURNS TABLE(kind text, enabled boolean, version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_kind text := p_request->>'kind';
  v_enabled boolean := (p_request->>'enabled')::boolean;
  v_threshold_text text := nullif(p_request->>'threshold', '');
  v_threshold bigint;
  v_version bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_workspace_member(v_workspace) OR v_kind IS NULL
     OR v_kind NOT IN ('partner_transaction', 'budget_threshold', 'bill_due') OR v_enabled IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_threshold_text IS NOT NULL THEN
    IF v_threshold_text !~ '^[0-9]+$' OR v_threshold_text::numeric <= 0 OR v_threshold_text::numeric > 9223372036854775807 THEN
      RAISE EXCEPTION 'INVALID_AMOUNT';
    END IF;
    v_threshold := v_threshold_text::bigint;
  END IF;
  IF v_kind = 'budget_threshold' AND v_enabled AND v_threshold IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF v_kind <> 'budget_threshold' AND v_threshold IS NOT NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = v_workspace AND w.archived_at IS NULL) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  INSERT INTO public.notification_preferences(user_id, workspace_id, kind, enabled, threshold)
  VALUES (auth.uid(), v_workspace, v_kind, v_enabled, v_threshold)
  ON CONFLICT ON CONSTRAINT notification_preferences_pkey DO UPDATE
    SET enabled = EXCLUDED.enabled, threshold = EXCLUDED.threshold,
        version = public.notification_preferences.version + 1, updated_at = now()
  RETURNING public.notification_preferences.version INTO v_version;
  RETURN QUERY SELECT v_kind, v_enabled, v_version;
END; $$;

REVOKE ALL ON FUNCTION public.list_notifications(jsonb), public.mark_notification_read(jsonb),
  public.get_notification_preferences(jsonb), public.set_notification_preference(jsonb),
  public.materialize_due_reminder_notifications(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_notifications(jsonb), public.mark_notification_read(jsonb),
  public.get_notification_preferences(jsonb), public.set_notification_preference(jsonb),
  public.materialize_due_reminder_notifications(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
