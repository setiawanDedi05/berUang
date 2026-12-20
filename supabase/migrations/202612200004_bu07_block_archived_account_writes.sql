-- Archived workspaces are read-only for account writes.

CREATE OR REPLACE FUNCTION public.save_account(p_request jsonb)
RETURNS TABLE(account_id uuid, account_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid := nullif(p_request->>'account_id', '')::uuid;
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_name text := btrim(p_request->>'name');
  v_type text := p_request->>'type';
  v_version bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.memberships AS m
    JOIN public.workspaces AS w ON w.id = m.workspace_id
    WHERE m.workspace_id = v_workspace
      AND m.user_id = auth.uid()
      AND m.role = 'owner'
      AND m.status = 'active'
      AND w.archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_name IS NULL OR v_type NOT IN ('cash', 'bank', 'e_wallet', 'credit') THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  IF v_id IS NULL THEN
    INSERT INTO public.accounts(id, workspace_id, name, type, owner_label, credit_limit)
    VALUES (
      gen_random_uuid(), v_workspace, v_name, v_type,
      p_request->>'owner_label', nullif(p_request->>'credit_limit', '')::bigint
    )
    RETURNING id, version INTO v_id, v_version;
  ELSE
    UPDATE public.accounts AS a
    SET name = v_name,
        type = v_type,
        owner_label = p_request->>'owner_label',
        credit_limit = nullif(p_request->>'credit_limit', '')::bigint,
        version = a.version + 1
    WHERE a.id = v_id
      AND a.workspace_id = v_workspace
      AND a.archived_at IS NULL
    RETURNING a.version INTO v_version;
  END IF;
  IF v_version IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  RETURN QUERY SELECT v_id, v_version;
END; $$;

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
    JOIN public.workspaces AS w ON w.id = m.workspace_id
    WHERE m.workspace_id = v_workspace
      AND m.user_id = auth.uid()
      AND m.role = 'owner'
      AND m.status = 'active'
      AND w.archived_at IS NULL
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
  RETURN QUERY SELECT v_account, v_version, v_archived;
END; $$;

REVOKE ALL ON FUNCTION public.save_account(jsonb), public.archive_account(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_account(jsonb), public.archive_account(jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
