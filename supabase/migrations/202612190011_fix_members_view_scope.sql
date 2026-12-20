-- BU-04: expose only minimal member identity within the viewer's active workspace.
CREATE OR REPLACE FUNCTION public.is_active_workspace_member(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships
    WHERE workspace_id = p_workspace_id AND user_id = auth.uid() AND status = 'active'
  );
$$;
REVOKE ALL ON FUNCTION public.is_active_workspace_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_workspace_member(uuid) TO authenticated;

DROP POLICY IF EXISTS memberships_workspace_select ON public.memberships;
CREATE POLICY memberships_workspace_select ON public.memberships
  FOR SELECT TO authenticated
  USING (public.is_active_workspace_member(workspace_id));

CREATE OR REPLACE VIEW public.v_members AS
SELECT
  m.workspace_id,
  m.user_id,
  p.display_name,
  m.role,
  m.status,
  (m.role = 'owner' AND w.owner_id = m.user_id) AS is_primary_owner
FROM public.memberships AS m
JOIN public.workspaces AS w ON w.id = m.workspace_id
JOIN public.profiles AS p ON p.id = m.user_id
WHERE m.status = 'active'
  AND public.is_active_workspace_member(m.workspace_id);
REVOKE ALL ON TABLE public.v_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_members TO authenticated;
