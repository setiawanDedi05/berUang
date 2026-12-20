-- BU-04: disambiguate archive_workspace references.
CREATE OR REPLACE FUNCTION public.archive_workspace(p_request jsonb)
RETURNS TABLE(workspace_id uuid, archived_at timestamptz, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_archived timestamptz := now(); v_version bigint;
BEGIN
  IF p_request->>'confirmed' <> 'true' OR NOT EXISTS (
    SELECT 1 FROM public.memberships AS membership
    WHERE membership.workspace_id = v_workspace
      AND membership.user_id = auth.uid()
      AND membership.role = 'owner'
      AND membership.status = 'active'
  ) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.workspaces AS workspace
  SET archived_at = v_archived, version = workspace.version + 1
  WHERE workspace.id = v_workspace AND workspace.archived_at IS NULL
  RETURNING workspace.version INTO v_version;
  IF v_version IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  UPDATE public.invitations AS invitation
  SET revoked_at = v_archived
  WHERE invitation.workspace_id = v_workspace
    AND invitation.used_at IS NULL AND invitation.revoked_at IS NULL;
  RETURN QUERY SELECT v_workspace, v_archived, v_version;
END; $$;
