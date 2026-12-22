-- Disambiguate the conflict target from the RETURNS TABLE output variable `kind`.
CREATE OR REPLACE FUNCTION public.set_notification_preference(p_request jsonb)
RETURNS TABLE(kind text, enabled boolean, version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_kind text := p_request->>'kind';
  v_enabled boolean := (p_request->>'enabled')::boolean;
  v_version bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_workspace_member(v_workspace)
     OR v_kind IS DISTINCT FROM 'partner_transaction' OR v_enabled IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = v_workspace AND w.type = 'shared' AND w.archived_at IS NULL) THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  INSERT INTO public.notification_preferences(user_id, workspace_id, kind, enabled)
  VALUES (auth.uid(), v_workspace, v_kind, v_enabled)
  ON CONFLICT ON CONSTRAINT notification_preferences_pkey DO UPDATE
    SET enabled = EXCLUDED.enabled, version = public.notification_preferences.version + 1, updated_at = now()
  RETURNING public.notification_preferences.version INTO v_version;
  RETURN QUERY SELECT v_kind, v_enabled, v_version;
END; $$;

NOTIFY pgrst, 'reload schema';
