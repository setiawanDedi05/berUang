-- BU-10 decision: a new workspace must configure its first period explicitly.
-- Existing periods are preserved; only automatic creation for future workspaces is removed.
DROP TRIGGER IF EXISTS workspaces_initial_period ON public.workspaces;
NOTIFY pgrst, 'reload schema';
