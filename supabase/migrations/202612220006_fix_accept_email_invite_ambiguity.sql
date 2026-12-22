-- Disambiguate the memberships primary key from accept_invite's workspace_id output.
CREATE OR REPLACE FUNCTION public.accept_invite(p_request jsonb)
RETURNS TABLE(workspace_id uuid, workspace_version bigint, my_role text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_invite uuid := (p_request->>'invite_id')::uuid;
  v_email text := lower(coalesce(auth.jwt()->>'email', ''));
  v_workspace uuid;
  v_version bigint;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  IF v_email = '' OR NOT EXISTS (
    SELECT 1 FROM auth.users AS u
    WHERE u.id=auth.uid() AND lower(u.email)=v_email AND u.email_confirmed_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;

  SELECT i.workspace_id INTO v_workspace
  FROM public.invitations AS i
  WHERE i.id=v_invite AND lower(i.invited_email)=v_email;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;

  PERFORM 1 FROM public.workspaces AS w
  WHERE w.id=v_workspace AND w.type='shared' AND w.archived_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;

  SELECT i.workspace_id, w.version INTO v_workspace, v_version
  FROM public.invitations AS i
  JOIN public.workspaces AS w ON w.id=i.workspace_id
  WHERE i.id=v_invite AND lower(i.invited_email)=v_email
    AND w.type='shared' AND w.archived_at IS NULL
  FOR UPDATE OF i;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.invitations AS i
    JOIN public.memberships AS m ON m.workspace_id=i.workspace_id
    WHERE i.id=v_invite AND i.used_by=auth.uid()
      AND m.user_id=auth.uid() AND m.status='active'
  ) THEN
    RETURN QUERY SELECT v_workspace, v_version, 'member'::text;
    RETURN;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.invitations AS i
    WHERE i.id=v_invite AND (i.used_at IS NOT NULL OR i.revoked_at IS NOT NULL OR i.expires_at <= now())
  ) THEN
    RAISE EXCEPTION 'INVITE_UNAVAILABLE';
  END IF;

  INSERT INTO public.memberships(workspace_id,user_id,role)
  VALUES(v_workspace,auth.uid(),'member')
  ON CONFLICT ON CONSTRAINT memberships_pkey DO UPDATE SET status='active';
  UPDATE public.invitations AS i SET used_at=now(), used_by=auth.uid() WHERE i.id=v_invite;
  RETURN QUERY SELECT v_workspace, v_version, 'member'::text;
END; $$;
