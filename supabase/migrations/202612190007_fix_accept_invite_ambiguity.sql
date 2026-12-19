-- BU-03: disambiguate workspace_id from the RPC output column.
CREATE OR REPLACE FUNCTION public.accept_invite(p_request jsonb)
RETURNS TABLE(workspace_id uuid, workspace_version bigint, my_role text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_token text := p_request->>'token'; v_workspace uuid; v_version bigint;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  SELECT i.workspace_id, w.version INTO v_workspace, v_version
  FROM public.invitations AS i
  JOIN public.workspaces AS w ON w.id = i.workspace_id
  WHERE i.token_hash = md5(v_token)
    AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
    AND w.type = 'shared' AND w.archived_at IS NULL
  FOR UPDATE OF i;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;
  INSERT INTO public.memberships AS m (workspace_id, user_id, role)
    VALUES (v_workspace, auth.uid(), 'member')
    ON CONFLICT ON CONSTRAINT memberships_pkey DO UPDATE SET status = 'active';
  UPDATE public.invitations AS i SET used_at = now() WHERE i.token_hash = md5(v_token);
  RETURN QUERY SELECT v_workspace, v_version, 'member'::text;
END; $$;
