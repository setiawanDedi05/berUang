-- BU-04: ownership transfer, member revoke, leave, and archive.
CREATE OR REPLACE FUNCTION public.transfer_ownership(p_request jsonb)
RETURNS TABLE(owner_id uuid, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := (p_request->>'workspace_id')::uuid; v_new uuid := (p_request->>'new_owner_id')::uuid; v_version bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM memberships WHERE workspace_id=v_workspace AND user_id=auth.uid() AND role='owner' AND status='active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM memberships WHERE workspace_id=v_workspace AND user_id=v_new AND status='active') THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  UPDATE memberships SET role='member' WHERE workspace_id=v_workspace AND user_id=auth.uid();
  UPDATE memberships SET role='owner' WHERE workspace_id=v_workspace AND user_id=v_new;
  UPDATE workspaces SET version=version+1 WHERE id=v_workspace RETURNING version INTO v_version;
  RETURN QUERY SELECT v_new, v_version;
END; $$;

CREATE OR REPLACE FUNCTION public.revoke_member(p_request jsonb)
RETURNS TABLE(member_id uuid, status text, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := (p_request->>'workspace_id')::uuid; v_member uuid := (p_request->>'member_id')::uuid; v_version bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM memberships WHERE workspace_id=v_workspace AND user_id=auth.uid() AND role='owner' AND status='active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_member = auth.uid() OR NOT EXISTS (SELECT 1 FROM memberships WHERE workspace_id=v_workspace AND user_id=v_member AND status='active') THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  UPDATE memberships SET status='revoked' WHERE workspace_id=v_workspace AND user_id=v_member;
  UPDATE workspaces SET version=version+1 WHERE id=v_workspace RETURNING version INTO v_version;
  RETURN QUERY SELECT v_member, 'revoked'::text, v_version;
END; $$;

CREATE OR REPLACE FUNCTION public.leave_workspace(p_request jsonb)
RETURNS TABLE(workspace_id uuid, status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := (p_request->>'workspace_id')::uuid; v_role text;
BEGIN
  SELECT role INTO v_role FROM memberships WHERE workspace_id=v_workspace AND user_id=auth.uid() AND status='active';
  IF v_role IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_role='owner' AND NOT EXISTS (SELECT 1 FROM memberships WHERE workspace_id=v_workspace AND role='owner' AND status='active' AND user_id<>auth.uid()) THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
  UPDATE memberships SET status='revoked' WHERE workspace_id=v_workspace AND user_id=auth.uid();
  UPDATE workspaces SET version=version+1 WHERE id=v_workspace;
  RETURN QUERY SELECT v_workspace, 'left'::text;
END; $$;

CREATE OR REPLACE FUNCTION public.archive_workspace(p_request jsonb)
RETURNS TABLE(workspace_id uuid, archived_at timestamptz, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := (p_request->>'workspace_id')::uuid; v_archived timestamptz := now(); v_version bigint;
BEGIN
  IF p_request->>'confirmed' <> 'true' OR NOT EXISTS (SELECT 1 FROM memberships WHERE workspace_id=v_workspace AND user_id=auth.uid() AND role='owner' AND status='active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE workspaces SET archived_at=v_archived, version=version+1 WHERE id=v_workspace AND archived_at IS NULL RETURNING version INTO v_version;
  IF v_version IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  UPDATE invitations SET revoked_at=v_archived WHERE workspace_id=v_workspace AND used_at IS NULL AND revoked_at IS NULL;
  RETURN QUERY SELECT v_workspace, v_archived, v_version;
END; $$;

REVOKE ALL ON FUNCTION public.transfer_ownership(jsonb), public.revoke_member(jsonb), public.leave_workspace(jsonb), public.archive_workspace(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_ownership(jsonb), public.revoke_member(jsonb), public.leave_workspace(jsonb), public.archive_workspace(jsonb) TO authenticated;
