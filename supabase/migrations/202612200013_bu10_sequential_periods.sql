-- BU-10: allow a new period only after the current period has ended.

CREATE OR REPLACE FUNCTION public.define_period(p_request jsonb)
RETURNS TABLE(period_id uuid, period_version bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_start date := (p_request->>'start_date')::date;
  v_end date := (p_request->>'end_date')::date;
  v_today date;
  v_id uuid;
  v_version bigint;
BEGIN
  SELECT (now() AT TIME ZONE coalesce(w.timezone, 'Asia/Jakarta'))::date
  INTO v_today
  FROM public.workspaces AS w
  WHERE w.id = v_workspace;

  IF NOT EXISTS (
    SELECT 1
    FROM public.memberships AS m
    JOIN public.workspaces AS w ON w.id = m.workspace_id
    WHERE m.workspace_id = v_workspace
      AND m.user_id = auth.uid()
      AND m.role = 'owner'
      AND m.status = 'active'
      AND w.archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  IF v_start IS NULL OR v_end IS NULL OR v_start > v_end THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.periods AS p
    WHERE p.workspace_id = v_workspace
      AND p.start_date <= v_today
      AND p.end_date >= v_today
  ) THEN
    RAISE EXCEPTION 'PERIOD_ACTIVE';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.periods AS p
    WHERE p.workspace_id = v_workspace
      AND daterange(p.start_date, p.end_date, '[]') && daterange(v_start, v_end, '[]')
  ) THEN
    RAISE EXCEPTION 'PERIOD_OVERLAP';
  END IF;

  INSERT INTO public.periods(workspace_id, start_date, end_date)
  VALUES (v_workspace, v_start, v_end)
  RETURNING id, version INTO v_id, v_version;

  RETURN QUERY SELECT v_id, v_version;
EXCEPTION WHEN exclusion_violation OR unique_violation THEN
  RAISE EXCEPTION 'PERIOD_OVERLAP';
END;
$$;

REVOKE ALL ON FUNCTION public.define_period(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.define_period(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
