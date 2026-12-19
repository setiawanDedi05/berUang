-- BU-02: workspace membership, scoped workspace view, and atomic creation RPC.
CREATE TABLE IF NOT EXISTS public.workspaces (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  type text NOT NULL CHECK (type IN ('personal', 'shared')),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  timezone text NOT NULL DEFAULT 'Asia/Jakarta',
  period_rule jsonb NOT NULL DEFAULT '{"kind":"monthly"}'::jsonb,
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.memberships (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'member')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces FORCE ROW LEVEL SECURITY;
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.workspaces, public.memberships FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.workspaces, public.memberships TO authenticated;
CREATE POLICY workspaces_member_select ON public.workspaces FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.memberships m WHERE m.workspace_id = id AND m.user_id = auth.uid() AND m.status = 'active'));
CREATE POLICY memberships_self_select ON public.memberships FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE OR REPLACE VIEW public.v_my_workspaces WITH (security_invoker = true) AS
SELECT w.id AS workspace_id, w.name, w.type, m.role AS my_role, w.timezone,
  w.period_rule, w.version AS workspace_version, w.archived_at
FROM public.workspaces w JOIN public.memberships m ON m.workspace_id = w.id
WHERE m.user_id = auth.uid() AND m.status = 'active';
REVOKE ALL ON TABLE public.v_my_workspaces FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_my_workspaces TO authenticated;
CREATE OR REPLACE FUNCTION public.create_workspace(p_request jsonb)
RETURNS TABLE(workspace_id uuid, workspace_version bigint, my_role text)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_id uuid := gen_random_uuid(); v_name text := btrim(p_request->>'name'); v_type text := p_request->>'type';
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  IF v_type NOT IN ('personal', 'shared') OR v_name IS NULL OR char_length(v_name) > 120 THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  INSERT INTO public.workspaces(id, owner_id, type, name) VALUES (v_id, auth.uid(), v_type, v_name);
  INSERT INTO public.memberships(workspace_id, user_id, role) VALUES (v_id, auth.uid(), 'owner');
  RETURN QUERY SELECT v_id, 1::bigint, 'owner'::text;
END; $$;
REVOKE ALL ON FUNCTION public.create_workspace(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_workspace(jsonb) TO authenticated;
