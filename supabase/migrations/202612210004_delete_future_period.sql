CREATE OR REPLACE FUNCTION public.delete_future_period(p_request jsonb)
RETURNS TABLE(period_id uuid, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_period uuid := nullif(p_request->>'period_id', '')::uuid;
  v_workspace_version bigint;
  v_period_version bigint;
  v_timezone text;
  v_start date;
  v_status text;
  v_today date;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  IF v_workspace IS NULL OR v_period IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;

  SELECT w.version, w.timezone INTO v_workspace_version, v_timezone
  FROM public.workspaces AS w
  JOIN public.memberships AS m ON m.workspace_id = w.id
  WHERE w.id = v_workspace
    AND m.user_id = auth.uid()
    AND m.status = 'active'
    AND m.role = 'owner'
    AND w.archived_at IS NULL
  FOR UPDATE OF w;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF nullif(p_request->>'workspace_version', '')::bigint IS DISTINCT FROM v_workspace_version THEN
    RAISE EXCEPTION 'STALE_VERSION';
  END IF;

  SELECT p.version, p.start_date, p.status INTO v_period_version, v_start, v_status
  FROM public.periods AS p
  WHERE p.id = v_period AND p.workspace_id = v_workspace
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF nullif(p_request->>'period_version', '')::bigint IS DISTINCT FROM v_period_version THEN
    RAISE EXCEPTION 'STALE_VERSION';
  END IF;

  v_today := (now() AT TIME ZONE v_timezone)::date;
  IF v_start <= v_today OR v_status <> 'open' THEN RAISE EXCEPTION 'PERIOD_NOT_FUTURE'; END IF;
  IF EXISTS (SELECT 1 FROM public.transactions t WHERE t.workspace_id = v_workspace AND t.period_id = v_period)
     OR EXISTS (SELECT 1 FROM public.budget_entries b WHERE b.workspace_id = v_workspace AND b.period_id = v_period) THEN
    RAISE EXCEPTION 'PERIOD_IN_USE';
  END IF;

  DELETE FROM public.accounts AS a
  WHERE a.workspace_id = v_workspace AND a.period_id = v_period;
  DELETE FROM public.periods AS p WHERE p.id = v_period AND p.workspace_id = v_workspace;

  UPDATE public.workspaces AS w
  SET version = w.version + 1
  WHERE w.id = v_workspace
  RETURNING w.version INTO v_workspace_version;

  RETURN QUERY SELECT v_period, v_workspace_version;
END; $$;

REVOKE ALL ON FUNCTION public.delete_future_period(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_future_period(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
