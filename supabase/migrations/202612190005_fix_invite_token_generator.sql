-- BU-03: avoid relying on pgcrypto gen_random_bytes search_path availability.
CREATE OR REPLACE FUNCTION public.create_invite(p_request jsonb)
RETURNS TABLE(invite_id uuid, expires_at timestamptz, workspace_version bigint, token text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_id uuid := gen_random_uuid(); v_exp timestamptz := now() + interval '24 hours';
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM memberships WHERE workspace_id=v_workspace AND user_id=auth.uid() AND role='owner' AND status='active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM workspaces WHERE id=v_workspace AND type='shared' AND archived_at IS NULL) THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  INSERT INTO invitations(id, workspace_id, token_hash, expires_at, created_by)
    VALUES (v_id, v_workspace, encode(digest(v_token, 'sha256'), 'hex'), v_exp, auth.uid());
  RETURN QUERY SELECT v_id, v_exp, (SELECT version FROM workspaces WHERE id=v_workspace), v_token;
END; $$;
REVOKE ALL ON FUNCTION public.create_invite(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invite(jsonb) TO authenticated;
