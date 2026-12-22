-- Qualify invitation columns because invited_email is also a RETURNS TABLE output.
CREATE OR REPLACE FUNCTION public.create_invite(p_request jsonb)
RETURNS TABLE(invite_id uuid, expires_at timestamptz, workspace_version bigint, invited_email text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_email text := lower(trim(p_request->>'email'));
  v_replace uuid := nullif(p_request->>'replace_invite_id', '')::uuid;
  v_id uuid := gen_random_uuid();
  v_exp timestamptz := now() + interval '24 hours';
  v_version bigint;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  IF v_email IS NULL OR length(v_email) > 320 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  SELECT w.version INTO v_version FROM workspaces w
  JOIN memberships m ON m.workspace_id=w.id
  WHERE w.id=v_workspace AND w.type='shared' AND w.archived_at IS NULL
    AND m.user_id=auth.uid() AND m.role='owner' AND m.status='active'
  FOR UPDATE OF w;
  IF v_version IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF EXISTS (SELECT 1 FROM auth.users u WHERE u.id=auth.uid() AND lower(u.email)=v_email) THEN RAISE EXCEPTION 'INVITE_SELF'; END IF;
  IF v_replace IS NOT NULL THEN
    UPDATE public.invitations AS i SET revoked_at=now()
    WHERE i.id=v_replace AND i.workspace_id=v_workspace AND i.used_at IS NULL AND i.revoked_at IS NULL;
  END IF;
  UPDATE public.invitations AS i SET revoked_at=now()
  WHERE i.workspace_id=v_workspace AND lower(i.invited_email)=v_email AND i.used_at IS NULL AND i.revoked_at IS NULL;
  INSERT INTO public.invitations(id, workspace_id, token_hash, invited_email, expires_at, created_by)
  VALUES (v_id, v_workspace, NULL, v_email, v_exp, auth.uid());
  RETURN QUERY SELECT v_id, v_exp, v_version, v_email;
END; $$;
