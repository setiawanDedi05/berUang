-- BU-05: hide archived accounts from the default active-account list.
CREATE OR REPLACE FUNCTION public.list_accounts(p_request jsonb)
RETURNS TABLE(account_id uuid,name text,type text,owner_label text,balance bigint,credit_limit bigint,account_version bigint,archived_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT a.id, a.name, a.type, a.owner_label,
    coalesce(sum(le.amount_signed), 0)::bigint,
    a.credit_limit, a.version, a.archived_at
  FROM public.accounts AS a
  LEFT JOIN public.ledger_entries AS le ON le.account_id = a.id
  WHERE a.workspace_id = (p_request->>'workspace_id')::uuid
    AND public.is_active_workspace_member(a.workspace_id)
    AND (coalesce((p_request->>'include_archived')::boolean, false) OR a.archived_at IS NULL)
  GROUP BY a.id, a.name, a.type, a.owner_label, a.credit_limit, a.version, a.archived_at;
$$;

REVOKE ALL ON FUNCTION public.list_accounts(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_accounts(jsonb) TO authenticated;
