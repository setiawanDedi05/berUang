-- Product model: one primary finance workspace per account.

CREATE OR REPLACE FUNCTION public.create_workspace(p_request jsonb)
RETURNS TABLE(workspace_id uuid, workspace_version bigint, my_role text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid := gen_random_uuid();
  v_name text := btrim(p_request->>'name');
  v_type text := coalesce(nullif(p_request->>'type', ''), 'shared');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  IF EXISTS (SELECT 1 FROM public.workspaces WHERE owner_id = auth.uid()) THEN
    RAISE EXCEPTION 'WORKSPACE_EXISTS';
  END IF;
  IF v_type NOT IN ('personal', 'shared') OR v_name IS NULL OR char_length(v_name) > 120 THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  INSERT INTO public.workspaces(id, owner_id, type, name)
  VALUES (v_id, auth.uid(), v_type, v_name);
  INSERT INTO public.memberships(workspace_id, user_id, role)
  VALUES (v_id, auth.uid(), 'owner');
  RETURN QUERY SELECT v_id, 1::bigint, 'owner'::text;
END; $$;

REVOKE ALL ON FUNCTION public.create_workspace(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_workspace(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
