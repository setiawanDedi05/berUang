-- BU-06: read transaction history through an explicit RPC.
-- This avoids relying on PostgREST's nested relationship cache for the list view.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint AS constraint_item
    WHERE constraint_item.conrelid = 'public.transaction_splits'::regclass
      AND constraint_item.confrelid = 'public.transactions'::regclass
      AND constraint_item.contype = 'f'
  ) THEN
    ALTER TABLE public.transaction_splits
      ADD CONSTRAINT transaction_splits_transaction_id_fkey
      FOREIGN KEY (transaction_id) REFERENCES public.transactions(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.list_transactions(p_request jsonb)
RETURNS TABLE(
  transaction_id uuid,
  type text,
  amount bigint,
  effective_date date,
  note text,
  account_id uuid,
  splits jsonb
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT
    t.id,
    t.type,
    t.amount,
    t.effective_date,
    t.note,
    (
      SELECT le.account_id
      FROM public.ledger_entries AS le
      WHERE le.transaction_id = t.id
      ORDER BY le.line_no
      LIMIT 1
    ),
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'category_id', s.category_id,
            'category_name', c.name,
            'budget_id', s.budget_id,
            'amount', s.amount
          ) ORDER BY s.line_no
        )
        FROM public.transaction_splits AS s
        JOIN public.categories AS c ON c.id = s.category_id
        WHERE s.transaction_id = t.id
      ),
      '[]'::jsonb
    )
  FROM public.transactions AS t
  WHERE t.workspace_id = (p_request->>'workspace_id')::uuid
    AND public.is_active_workspace_member(t.workspace_id)
  ORDER BY t.effective_date DESC, t.created_at DESC
  LIMIT 50;
$$;

REVOKE ALL ON FUNCTION public.list_transactions(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_transactions(jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
