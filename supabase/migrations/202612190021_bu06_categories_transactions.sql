-- BU-06: category foundation and transaction types for income/expense.
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.categories FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.categories TO authenticated;
CREATE POLICY categories_member_read ON public.categories FOR SELECT TO authenticated
  USING (public.is_active_workspace_member(workspace_id));

ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('opening', 'income', 'expense'));

CREATE OR REPLACE FUNCTION public.list_categories(p_request jsonb)
RETURNS TABLE(category_id uuid, name text, category_version bigint)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id, c.name, c.version
  FROM public.categories AS c
  WHERE c.workspace_id = (p_request->>'workspace_id')::uuid
    AND public.is_active_workspace_member(c.workspace_id)
  ORDER BY c.name, c.id;
$$;

CREATE OR REPLACE FUNCTION public.save_category(p_request jsonb)
RETURNS TABLE(category_id uuid, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_category uuid := nullif(p_request->>'category_id', '')::uuid;
  v_name text := btrim(p_request->>'name');
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_name IS NULL OR v_name = '' THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF v_category IS NULL THEN
    INSERT INTO public.categories(workspace_id, name) VALUES (v_workspace, v_name)
    RETURNING id INTO v_category;
  ELSE
    UPDATE public.categories AS c SET name = v_name, version = c.version + 1
    WHERE c.id = v_category AND c.workspace_id = v_workspace;
    IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  END IF;
  RETURN QUERY SELECT v_category, (SELECT w.version FROM public.workspaces AS w WHERE w.id = v_workspace);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'DUPLICATE_CATEGORY';
END; $$;

REVOKE ALL ON FUNCTION public.list_categories(jsonb), public.save_category(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_categories(jsonb), public.save_category(jsonb) TO authenticated;
