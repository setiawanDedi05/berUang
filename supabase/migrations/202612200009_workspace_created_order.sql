-- Keep workspace list ordered by newest workspace creation time.
CREATE OR REPLACE VIEW public.v_my_workspaces WITH (security_invoker = true) AS
SELECT w.id AS workspace_id, w.name, w.type, m.role AS my_role, w.timezone,
  w.period_rule, w.version AS workspace_version, w.archived_at, w.created_at
FROM public.workspaces AS w
JOIN public.memberships AS m ON m.workspace_id = w.id
WHERE m.user_id = auth.uid() AND m.status = 'active';

REVOKE ALL ON TABLE public.v_my_workspaces FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_my_workspaces TO authenticated;
NOTIFY pgrst, 'reload schema';
