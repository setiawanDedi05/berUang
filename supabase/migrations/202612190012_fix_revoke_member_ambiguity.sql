-- BU-04: disambiguate the revoke_member output status from table columns.
CREATE OR REPLACE FUNCTION public.revoke_member(p_request jsonb)
RETURNS TABLE(member_id uuid, status text, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_member uuid := (p_request->>'member_id')::uuid; v_version bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.memberships AS actor
    WHERE actor.workspace_id = v_workspace AND actor.user_id = auth.uid()
      AND actor.role = 'owner' AND actor.status = 'active'
  ) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_member = auth.uid() OR NOT EXISTS (
    SELECT 1 FROM public.memberships AS target
    WHERE target.workspace_id = v_workspace AND target.user_id = v_member
      AND target.status = 'active'
  ) THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  UPDATE public.memberships AS target SET status = 'revoked'
    WHERE target.workspace_id = v_workspace AND target.user_id = v_member;
  UPDATE public.workspaces AS workspace SET version = workspace.version + 1
    WHERE workspace.id = v_workspace RETURNING workspace.version INTO v_version;
  RETURN QUERY SELECT v_member, 'revoked'::text, v_version;
END; $$;
