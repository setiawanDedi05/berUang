-- BU-09: expose the signed ledger delta for adjustment display.

DROP FUNCTION IF EXISTS public.list_transactions(jsonb);
CREATE OR REPLACE FUNCTION public.list_transactions(p_request jsonb)
RETURNS TABLE(
  transaction_id uuid, type text, amount bigint, signed_amount bigint,
  effective_date date, note text, account_ids uuid[], root_id uuid,
  version bigint, status text, splits jsonb
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.type, t.amount,
    COALESCE((SELECT sum(le.amount_signed)::bigint FROM public.ledger_entries AS le
      WHERE le.transaction_id = t.id), 0::bigint),
    t.effective_date, t.note,
    ARRAY(SELECT le.account_id FROM public.ledger_entries AS le
      WHERE le.transaction_id = t.id ORDER BY le.line_no),
    t.root_id, t.version, t.status,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'category_id', s.category_id, 'category_name', c.name,
      'budget_id', s.budget_id, 'amount', s.amount
    ) ORDER BY s.line_no)
      FROM public.transaction_splits AS s
      JOIN public.categories AS c ON c.id = s.category_id
      WHERE s.transaction_id = t.id), '[]'::jsonb)
  FROM public.transactions AS t
  WHERE t.workspace_id = (p_request->>'workspace_id')::uuid
    AND public.is_active_workspace_member(t.workspace_id)
  ORDER BY t.effective_date DESC, t.created_at DESC
  LIMIT 50;
$$;

DROP FUNCTION IF EXISTS public.get_transaction(jsonb);
CREATE OR REPLACE FUNCTION public.get_transaction(p_request jsonb)
RETURNS TABLE(
  transaction_id uuid, type text, amount bigint, signed_amount bigint,
  effective_date date, note text, account_ids uuid[], root_id uuid,
  version bigint, status text, splits jsonb, created_at timestamptz
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.type, t.amount,
    COALESCE((SELECT sum(le.amount_signed)::bigint FROM public.ledger_entries AS le
      WHERE le.transaction_id = t.id), 0::bigint),
    t.effective_date, t.note,
    ARRAY(SELECT DISTINCT le.account_id FROM public.ledger_entries AS le
      WHERE le.transaction_id = t.id),
    t.root_id, t.version, t.status,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'category_id', s.category_id, 'category_name', c.name,
      'budget_id', s.budget_id, 'amount', s.amount
    ) ORDER BY s.line_no)
      FROM public.transaction_splits AS s
      JOIN public.categories AS c ON c.id = s.category_id
      WHERE s.transaction_id = t.id), '[]'::jsonb),
    t.created_at
  FROM public.transactions AS t
  WHERE t.id = COALESCE(
    nullif(p_request->>'transaction_id', '')::uuid,
    nullif(p_request->>'root_id', '')::uuid
  ) AND public.is_active_workspace_member(t.workspace_id);
$$;

REVOKE ALL ON FUNCTION public.list_transactions(jsonb), public.get_transaction(jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_transactions(jsonb), public.get_transaction(jsonb)
  TO authenticated;
NOTIFY pgrst, 'reload schema';
