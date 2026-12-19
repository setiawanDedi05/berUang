-- BU-03: use PostgreSQL built-in md5(text); remote project does not expose pgcrypto digest().
CREATE OR REPLACE FUNCTION public.create_invite(p_request jsonb)
RETURNS TABLE(invite_id uuid, expires_at timestamptz, workspace_version bigint, token text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_id uuid := gen_random_uuid(); v_exp timestamptz := now() + interval '24 hours';
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM memberships WHERE workspace_id=v_workspace AND user_id=auth.uid() AND role='owner' AND status='active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM workspaces WHERE id=v_workspace AND type='shared' AND archived_at IS NULL) THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  INSERT INTO invitations(id, workspace_id, token_hash, expires_at, created_by) VALUES (v_id, v_workspace, md5(v_token), v_exp, auth.uid());
  RETURN QUERY SELECT v_id, v_exp, (SELECT version FROM workspaces WHERE id=v_workspace), v_token;
END; $$;

CREATE OR REPLACE FUNCTION public.preview_invite(p_request jsonb)
RETURNS TABLE(workspace_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_token text := p_request->>'token';
BEGIN
  IF auth.uid() IS NULL OR v_token IS NULL OR length(v_token) < 20 THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;
  RETURN QUERY SELECT w.name FROM invitations i JOIN workspaces w ON w.id=i.workspace_id
    WHERE i.token_hash=md5(v_token) AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now() AND w.type='shared' AND w.archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.accept_invite(p_request jsonb)
RETURNS TABLE(workspace_id uuid, workspace_version bigint, my_role text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_token text := p_request->>'token'; v_workspace uuid; v_version bigint;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  SELECT i.workspace_id, w.version INTO v_workspace, v_version FROM invitations i JOIN workspaces w ON w.id=i.workspace_id WHERE i.token_hash=md5(v_token) AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now() AND w.type='shared' AND w.archived_at IS NULL FOR UPDATE OF i;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;
  INSERT INTO memberships(workspace_id,user_id,role) VALUES(v_workspace,auth.uid(),'member') ON CONFLICT (workspace_id,user_id) DO UPDATE SET status='active';
  UPDATE invitations SET used_at=now() WHERE token_hash=md5(v_token);
  RETURN QUERY SELECT v_workspace, v_version, 'member'::text;
END; $$;
