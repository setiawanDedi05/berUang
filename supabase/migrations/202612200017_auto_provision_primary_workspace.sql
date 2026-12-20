-- Product model: every authenticated account receives one primary finance workspace lazily.
-- This keeps Auth independent while making workspace provisioning atomic on first app load.

CREATE OR REPLACE FUNCTION public.ensure_primary_workspace(p_request jsonb DEFAULT '{}'::jsonb)
RETURNS TABLE(workspace_id uuid, workspace_version bigint, my_role text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace public.workspaces%ROWTYPE;
  v_name text := nullif(btrim(p_request->>'name'), '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));

  SELECT w.* INTO v_workspace
  FROM public.workspaces AS w
  WHERE w.owner_id = auth.uid()
  ORDER BY w.created_at ASC
  LIMIT 1;

  IF v_workspace.id IS NULL THEN
    IF v_name IS NULL THEN
      SELECT COALESCE(NULLIF(btrim(p.display_name), ''), 'Ruang keuangan')
      INTO v_name
      FROM public.profiles AS p
      WHERE p.id = auth.uid();
    END IF;
    v_name := left(COALESCE(v_name, 'Ruang keuangan'), 120);

    INSERT INTO public.workspaces(id, owner_id, type, name)
    VALUES (gen_random_uuid(), auth.uid(), 'shared', v_name)
    RETURNING * INTO v_workspace;

    INSERT INTO public.memberships(workspace_id, user_id, role)
    VALUES (v_workspace.id, auth.uid(), 'owner');
  END IF;

  RETURN QUERY SELECT v_workspace.id, v_workspace.version, 'owner'::text;
END; $$;

REVOKE ALL ON FUNCTION public.ensure_primary_workspace(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_primary_workspace(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
