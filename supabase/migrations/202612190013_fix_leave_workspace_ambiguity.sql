-- BU-04: disambiguate leave_workspace output workspace_id.
CREATE OR REPLACE FUNCTION public.leave_workspace(p_request jsonb)
RETURNS TABLE(workspace_id uuid, status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := (p_request->>'workspace_id')::uuid; v_role text;
BEGIN
  SELECT membership.role INTO v_role
  FROM public.memberships AS membership
  WHERE membership.workspace_id = v_workspace
    AND membership.user_id = auth.uid()
    AND membership.status = 'active';
  IF v_role IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_role = 'owner' AND NOT EXISTS (
    SELECT 1 FROM public.memberships AS other_owner
    WHERE other_owner.workspace_id = v_workspace
      AND other_owner.role = 'owner'
      AND other_owner.status = 'active'
      AND other_owner.user_id <> auth.uid()
  ) THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
  UPDATE public.memberships AS membership SET status = 'revoked'
    WHERE membership.workspace_id = v_workspace AND membership.user_id = auth.uid();
  UPDATE public.workspaces AS workspace SET version = workspace.version + 1
    WHERE workspace.id = v_workspace;
  RETURN QUERY SELECT v_workspace, 'left'::text;
END; $$;
