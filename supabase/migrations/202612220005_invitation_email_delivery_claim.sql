-- Prevent concurrent or repeated delivery attempts for the same workspace invitation.
ALTER TABLE public.invitations
  ADD COLUMN email_sent_at timestamptz,
  ADD COLUMN email_sending_at timestamptz;

CREATE OR REPLACE FUNCTION public.claim_invitation_email(p_request jsonb)
RETURNS TABLE(invited_email text, expires_at timestamptz, workspace_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_invite uuid := (p_request->>'invite_id')::uuid;
  v_email text := lower(coalesce(auth.jwt()->>'email', ''));
  v_invited_email text;
  v_expires_at timestamptz;
  v_workspace uuid;
  v_workspace_name text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  IF v_email = '' OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id=auth.uid() AND lower(u.email)=v_email AND u.email_confirmed_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  UPDATE public.invitations AS i
  SET email_sending_at=now()
  WHERE i.id=v_invite
    AND i.invited_email IS NOT NULL AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
    AND i.email_sent_at IS NULL AND (i.email_sending_at IS NULL OR i.email_sending_at < now() - interval '5 minutes')
    AND EXISTS (
      SELECT 1 FROM public.workspaces AS w
      WHERE w.id=i.workspace_id AND w.type='shared' AND w.archived_at IS NULL
    )
    AND EXISTS (
      SELECT 1 FROM public.memberships AS m
      WHERE m.workspace_id=i.workspace_id AND m.user_id=auth.uid() AND m.role='owner' AND m.status='active'
    )
  RETURNING i.invited_email, i.expires_at, i.workspace_id
  INTO v_invited_email, v_expires_at, v_workspace;

  IF NOT FOUND THEN RAISE EXCEPTION 'INVITE_EMAIL_UNAVAILABLE'; END IF;
  SELECT w.name INTO v_workspace_name FROM public.workspaces AS w WHERE w.id=v_workspace;
  RETURN QUERY SELECT v_invited_email, v_expires_at, v_workspace_name;
END; $$;

CREATE OR REPLACE FUNCTION public.finish_invitation_email(p_request jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_invite uuid := (p_request->>'invite_id')::uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  UPDATE public.invitations AS i
  SET email_sent_at=now(), email_sending_at=NULL
  WHERE i.id=v_invite AND i.email_sending_at IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.memberships AS m
      WHERE m.workspace_id=i.workspace_id AND m.user_id=auth.uid() AND m.role='owner' AND m.status='active'
    );
  IF NOT FOUND THEN RAISE EXCEPTION 'INVITE_EMAIL_UNAVAILABLE'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.release_invitation_email(p_request jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_invite uuid := (p_request->>'invite_id')::uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  UPDATE public.invitations AS i SET email_sending_at=NULL
  WHERE i.id=v_invite AND i.email_sent_at IS NULL AND EXISTS (
    SELECT 1 FROM public.memberships AS m
    WHERE m.workspace_id=i.workspace_id AND m.user_id=auth.uid() AND m.role='owner' AND m.status='active'
  );
END; $$;

REVOKE ALL ON FUNCTION public.claim_invitation_email(jsonb), public.finish_invitation_email(jsonb), public.release_invitation_email(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_invitation_email(jsonb), public.finish_invitation_email(jsonb), public.release_invitation_email(jsonb) TO authenticated;
