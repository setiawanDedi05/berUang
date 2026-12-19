-- BU-03: revoke and replace active invitations atomically.
CREATE OR REPLACE FUNCTION public.create_invite(p_request jsonb)
RETURNS TABLE(invite_id uuid, expires_at timestamptz, workspace_version bigint, token text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_replace uuid := NULLIF(p_request->>'replace_invite_id','')::uuid;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_id uuid := gen_random_uuid(); v_exp timestamptz := now() + interval '24 hours';
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.workspace_id=v_workspace AND m.user_id=auth.uid() AND m.role='owner' AND m.status='active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id=v_workspace AND w.type='shared' AND w.archived_at IS NULL) THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF v_replace IS NOT NULL THEN UPDATE public.invitations i SET revoked_at=now() WHERE i.id=v_replace AND i.workspace_id=v_workspace AND i.used_at IS NULL AND i.revoked_at IS NULL; END IF;
  INSERT INTO public.invitations(id, workspace_id, token_hash, expires_at, created_by) VALUES (v_id, v_workspace, md5(v_token), v_exp, auth.uid());
  RETURN QUERY SELECT v_id, v_exp, (SELECT w.version FROM public.workspaces w WHERE w.id=v_workspace), v_token;
END; $$;

CREATE OR REPLACE FUNCTION public.revoke_invite(p_request jsonb)
RETURNS TABLE(invite_id uuid, revoked_at timestamptz, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := (p_request->>'invite_id')::uuid; v_workspace uuid; v_revoked timestamptz := now();
BEGIN
  SELECT i.workspace_id INTO v_workspace FROM public.invitations i WHERE i.id=v_id AND i.used_at IS NULL AND i.revoked_at IS NULL FOR UPDATE;
  IF v_workspace IS NULL OR NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.workspace_id=v_workspace AND m.user_id=auth.uid() AND m.role='owner' AND m.status='active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.invitations i SET revoked_at=v_revoked WHERE i.id=v_id;
  RETURN QUERY SELECT v_id, v_revoked, (SELECT w.version FROM public.workspaces w WHERE w.id=v_workspace);
END; $$;
REVOKE ALL ON FUNCTION public.create_invite(jsonb), public.revoke_invite(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invite(jsonb), public.revoke_invite(jsonb) TO authenticated;
