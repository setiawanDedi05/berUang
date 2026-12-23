-- BU-26: shared monthly bill reminders. A reminder only opens a prefilled form.
CREATE TABLE public.reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  day_of_month smallint NOT NULL CHECK (day_of_month BETWEEN 1 AND 31),
  template jsonb NOT NULL CHECK (jsonb_typeof(template) = 'object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminders FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.reminders FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.reminders TO authenticated;
DROP POLICY IF EXISTS reminders_member_read ON public.reminders;
CREATE POLICY reminders_member_read ON public.reminders
  FOR SELECT TO authenticated USING (public.is_active_workspace_member(workspace_id));

CREATE INDEX reminders_workspace_due_idx ON public.reminders(workspace_id, day_of_month, id);

CREATE OR REPLACE FUNCTION public.save_reminder(p_request jsonb)
RETURNS TABLE(reminder_id uuid, workspace_version bigint, next_due_date date)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_id uuid := nullif(p_request->>'reminder_id', '')::uuid;
  v_day_text text := p_request->>'day_of_month';
  v_day integer;
  v_template jsonb := p_request->'template';
  v_name text := btrim(coalesce(v_template->>'name', ''));
  v_amount_text text := nullif(v_template->>'amount', '');
  v_note text := coalesce(v_template->>'note', '');
  v_budget_text text := nullif(v_template->>'budget_id', '');
  v_amount numeric;
  v_budget uuid;
  v_version bigint;
  v_today date;
  v_candidate date;
  v_due date;
  v_month date;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace)
     OR EXISTS (SELECT 1 FROM public.workspaces AS w WHERE w.id = v_workspace AND w.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_day_text IS NULL OR v_day_text !~ '^[0-9]{1,2}$' OR jsonb_typeof(v_template) <> 'object'
     OR char_length(v_name) NOT BETWEEN 1 AND 120 OR char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  v_day := v_day_text::integer;
  IF v_day NOT BETWEEN 1 AND 31 THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF v_amount_text IS NOT NULL THEN
    IF v_amount_text !~ '^[0-9]+$' THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
    v_amount := v_amount_text::numeric;
    IF v_amount <= 0 OR v_amount > 9223372036854775807 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  END IF;
  IF v_budget_text IS NOT NULL THEN
    v_budget := v_budget_text::uuid;
    IF NOT EXISTS (SELECT 1 FROM public.budgets AS b WHERE b.id = v_budget AND b.workspace_id = v_workspace) THEN
      RAISE EXCEPTION 'INVALID_REQUEST';
    END IF;
  END IF;
  v_template := jsonb_strip_nulls(jsonb_build_object(
    'name', v_name,
    'amount', CASE WHEN v_amount_text IS NULL THEN NULL ELSE v_amount::text END,
    'note', nullif(v_note, ''),
    'budget_id', v_budget
  ));

  PERFORM 1 FROM public.workspaces AS w WHERE w.id = v_workspace FOR UPDATE;
  IF v_id IS NULL THEN
    INSERT INTO public.reminders(workspace_id, day_of_month, template)
    VALUES (v_workspace, v_day, v_template)
    RETURNING id, version INTO v_id, v_version;
  ELSE
    UPDATE public.reminders AS r
    SET day_of_month = v_day, template = v_template, version = r.version + 1, updated_at = now()
    WHERE r.id = v_id AND r.workspace_id = v_workspace
    RETURNING r.version INTO v_version;
    IF v_version IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  END IF;

  SELECT (now() AT TIME ZONE w.timezone)::date INTO v_today FROM public.workspaces AS w WHERE w.id = v_workspace;
  v_month := date_trunc('month', v_today)::date;
  v_candidate := v_month + (least(v_day, extract(day FROM (v_month + interval '1 month - 1 day'))::integer) - 1);
  IF v_candidate < v_today THEN
    v_month := (v_month + interval '1 month')::date;
    v_candidate := v_month + (least(v_day, extract(day FROM (v_month + interval '1 month - 1 day'))::integer) - 1);
  END IF;
  v_due := v_candidate;
  RETURN QUERY SELECT v_id, v_version, v_due;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_reminders(p_request jsonb)
RETURNS TABLE(reminder_id uuid, day_of_month smallint, template jsonb, next_due_date date, version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_today date;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT (now() AT TIME ZONE w.timezone)::date INTO v_today FROM public.workspaces AS w WHERE w.id = v_workspace;
  RETURN QUERY
  SELECT r.id, r.day_of_month, r.template,
    CASE WHEN due.candidate < v_today THEN due.next_candidate ELSE due.candidate END,
    r.version
  FROM public.reminders AS r
  CROSS JOIN LATERAL (
    SELECT date_trunc('month', v_today)::date AS this_month,
      date_trunc('month', v_today)::date +
        (least(r.day_of_month, extract(day FROM (date_trunc('month', v_today) + interval '1 month - 1 day'))::integer) - 1) AS candidate,
      (date_trunc('month', v_today) + interval '1 month')::date +
        (least(r.day_of_month, extract(day FROM (date_trunc('month', v_today) + interval '2 months - 1 day'))::integer) - 1) AS next_candidate
  ) AS due
  WHERE r.workspace_id = v_workspace
  ORDER BY CASE WHEN due.candidate < v_today THEN due.next_candidate ELSE due.candidate END, r.id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_reminder(jsonb), public.list_reminders(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_reminder(jsonb), public.list_reminders(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
