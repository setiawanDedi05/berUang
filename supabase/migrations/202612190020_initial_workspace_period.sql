-- BU-05: create the first monthly period for every workspace.
CREATE TABLE IF NOT EXISTS public.periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (start_date <= end_date),
  UNIQUE (workspace_id, start_date, end_date)
);

ALTER TABLE public.periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.periods FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.periods FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.periods TO authenticated;
CREATE POLICY periods_member_read ON public.periods FOR SELECT TO authenticated
  USING (public.is_active_workspace_member(workspace_id));

CREATE OR REPLACE FUNCTION public.create_initial_workspace_period()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_start date := date_trunc('month', now() AT TIME ZONE coalesce(NEW.timezone, 'Asia/Jakarta'))::date;
BEGIN
  INSERT INTO public.periods(workspace_id, start_date, end_date)
  VALUES (NEW.id, v_start, (v_start + interval '1 month - 1 day')::date)
  ON CONFLICT (workspace_id, start_date, end_date) DO NOTHING;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS workspaces_initial_period ON public.workspaces;
CREATE TRIGGER workspaces_initial_period
AFTER INSERT ON public.workspaces
FOR EACH ROW EXECUTE FUNCTION public.create_initial_workspace_period();

INSERT INTO public.periods(workspace_id, start_date, end_date)
SELECT w.id,
  date_trunc('month', w.created_at AT TIME ZONE coalesce(w.timezone, 'Asia/Jakarta'))::date,
  (date_trunc('month', w.created_at AT TIME ZONE coalesce(w.timezone, 'Asia/Jakarta')) + interval '1 month - 1 day')::date
FROM public.workspaces AS w
ON CONFLICT (workspace_id, start_date, end_date) DO NOTHING;

REVOKE ALL ON FUNCTION public.create_initial_workspace_period() FROM PUBLIC, anon, authenticated;
