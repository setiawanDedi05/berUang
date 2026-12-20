-- BU-05: disambiguate archive_account output columns from table columns.
CREATE OR REPLACE FUNCTION public.archive_account(p_request jsonb)
RETURNS TABLE(account_id uuid, account_version bigint, archived_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_account uuid := (p_request->>'account_id')::uuid;
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_archived timestamptz := now();
  v_version bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.memberships AS m
    WHERE m.workspace_id = v_workspace
      AND m.user_id = auth.uid()
      AND m.role = 'owner'
      AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  UPDATE public.accounts AS a
  SET archived_at = v_archived,
      version = a.version + 1
  WHERE a.id = v_account
    AND a.workspace_id = v_workspace
    AND a.archived_at IS NULL
  RETURNING a.version INTO v_version;

  IF v_version IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;

  RETURN QUERY
  SELECT v_account, v_version, v_archived;
END; $$;

REVOKE ALL ON FUNCTION public.archive_account(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_account(jsonb) TO authenticated;
