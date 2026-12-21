CREATE OR REPLACE FUNCTION public.rename_workspace(p_request jsonb)
RETURNS TABLE(workspace_id uuid, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_name text := btrim(coalesce(p_request->>'name', ''));
  v_version bigint;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  IF v_workspace IS NULL OR v_name = '' OR char_length(v_name) > 120 THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;

  SELECT w.version INTO v_version
  FROM public.workspaces AS w
  JOIN public.memberships AS m ON m.workspace_id = w.id
  WHERE w.id = v_workspace
    AND m.user_id = auth.uid()
    AND m.status = 'active'
    AND m.role = 'owner'
    AND w.archived_at IS NULL
  FOR UPDATE OF w;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF nullif(p_request->>'workspace_version', '')::bigint IS DISTINCT FROM v_version THEN
    RAISE EXCEPTION 'STALE_VERSION';
  END IF;

  UPDATE public.workspaces AS w
  SET name = v_name, version = w.version + 1
  WHERE w.id = v_workspace
  RETURNING w.version INTO v_version;

  RETURN QUERY SELECT v_workspace, v_version;
END; $$;

REVOKE ALL ON FUNCTION public.rename_workspace(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rename_workspace(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
