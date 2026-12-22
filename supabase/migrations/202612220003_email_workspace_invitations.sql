-- BU-03: invitations belong to an email address and are accepted after login.
UPDATE public.invitations
SET revoked_at = now()
WHERE used_at IS NULL AND revoked_at IS NULL;

ALTER TABLE public.invitations
  ALTER COLUMN token_hash DROP NOT NULL,
  ADD COLUMN invited_email text,
  ADD COLUMN used_by uuid REFERENCES auth.users(id);

ALTER TABLE public.invitations
  ADD CONSTRAINT invitations_email_or_token CHECK (
    (invited_email IS NOT NULL AND token_hash IS NULL)
    OR (invited_email IS NULL AND token_hash IS NOT NULL)
  );

CREATE INDEX invitations_pending_email_idx
  ON public.invitations (lower(invited_email), expires_at)
  WHERE used_at IS NULL AND revoked_at IS NULL AND invited_email IS NOT NULL;

DROP FUNCTION IF EXISTS public.create_invite(jsonb);
DROP FUNCTION IF EXISTS public.preview_invite(jsonb);
DROP FUNCTION IF EXISTS public.accept_invite(jsonb);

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
    UPDATE invitations AS i SET revoked_at=now()
    WHERE i.id=v_replace AND i.workspace_id=v_workspace AND i.used_at IS NULL AND i.revoked_at IS NULL;
  END IF;
  UPDATE invitations AS i SET revoked_at=now()
  WHERE i.workspace_id=v_workspace AND lower(i.invited_email)=v_email AND i.used_at IS NULL AND i.revoked_at IS NULL;
  INSERT INTO invitations(id, workspace_id, token_hash, invited_email, expires_at, created_by)
  VALUES (v_id, v_workspace, NULL, v_email, v_exp, auth.uid());
  RETURN QUERY SELECT v_id, v_exp, v_version, v_email;
END; $$;

CREATE OR REPLACE FUNCTION public.list_pending_invites()
RETURNS TABLE(invite_id uuid, workspace_name text, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_email text := lower(coalesce(auth.jwt()->>'email', ''));
BEGIN
  IF auth.uid() IS NULL OR v_email = '' OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id=auth.uid() AND lower(u.email)=v_email AND u.email_confirmed_at IS NOT NULL
  ) THEN RETURN; END IF;
  RETURN QUERY SELECT i.id, w.name, i.expires_at
    FROM invitations i JOIN workspaces w ON w.id=i.workspace_id
    WHERE lower(i.invited_email)=v_email AND i.used_at IS NULL AND i.revoked_at IS NULL
      AND i.expires_at > now() AND w.type='shared' AND w.archived_at IS NULL
    ORDER BY i.created_at DESC;
END; $$;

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
    SELECT 1 FROM auth.users u WHERE u.id=auth.uid() AND lower(u.email)=v_email AND u.email_confirmed_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;
  SELECT i.workspace_id INTO v_workspace FROM invitations i WHERE i.id=v_invite
    AND lower(i.invited_email)=v_email;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;
  PERFORM 1 FROM workspaces w WHERE w.id=v_workspace AND w.type='shared' AND w.archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;
  SELECT i.workspace_id, w.version INTO v_workspace, v_version FROM invitations i JOIN workspaces w ON w.id=i.workspace_id
    WHERE i.id=v_invite AND lower(i.invited_email)=v_email AND w.type='shared' AND w.archived_at IS NULL FOR UPDATE OF i;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'INVITE_UNAVAILABLE'; END IF;
  IF EXISTS (SELECT 1 FROM invitations i JOIN memberships m ON m.workspace_id=i.workspace_id
    WHERE i.id=v_invite AND i.used_by=auth.uid() AND m.user_id=auth.uid() AND m.status='active') THEN
    RETURN QUERY SELECT v_workspace, v_version, 'member'::text;
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM invitations i WHERE i.id=v_invite AND (i.used_at IS NOT NULL OR i.revoked_at IS NOT NULL OR i.expires_at <= now())) THEN
    RAISE EXCEPTION 'INVITE_UNAVAILABLE';
  END IF;
  INSERT INTO public.memberships(workspace_id,user_id,role) VALUES(v_workspace,auth.uid(),'member')
    ON CONFLICT ON CONSTRAINT memberships_pkey DO UPDATE SET status='active';
  UPDATE public.invitations AS i SET used_at=now(), used_by=auth.uid() WHERE i.id=v_invite;
  RETURN QUERY SELECT v_workspace, v_version, 'member'::text;
END; $$;

REVOKE ALL ON FUNCTION public.create_invite(jsonb), public.list_pending_invites(), public.accept_invite(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invite(jsonb), public.list_pending_invites(), public.accept_invite(jsonb) TO authenticated;
