-- Keep budget history atomic with split posting and transaction reversal.
CREATE OR REPLACE FUNCTION public.apply_budget_spend_for_split()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_transaction public.transactions%ROWTYPE;
BEGIN
  IF NEW.budget_id IS NULL THEN RETURN NEW; END IF;
  SELECT t.* INTO v_transaction FROM public.transactions AS t WHERE t.id = NEW.transaction_id;
  IF v_transaction.type = 'expense' AND v_transaction.period_id IS NOT NULL THEN
    INSERT INTO public.budget_entries(
      workspace_id, transaction_id, period_id, budget_id, line_no, kind, amount_signed
    ) VALUES (
      NEW.workspace_id, NEW.transaction_id, v_transaction.period_id, NEW.budget_id,
      NEW.line_no, 'spend', -NEW.amount
    );
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS transaction_split_budget_spend ON public.transaction_splits;
CREATE TRIGGER transaction_split_budget_spend
AFTER INSERT ON public.transaction_splits
FOR EACH ROW EXECUTE FUNCTION public.apply_budget_spend_for_split();

CREATE OR REPLACE FUNCTION public.apply_budget_reversal()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.type = 'reversal' AND NEW.period_id IS NOT NULL THEN
    INSERT INTO public.budget_entries(
      workspace_id, transaction_id, period_id, budget_id, line_no, kind, amount_signed
    )
    SELECT source.workspace_id, NEW.id, NEW.period_id, split.budget_id,
      split.line_no, 'spend', split.amount
    FROM public.transactions AS source
    JOIN public.transaction_splits AS split ON split.transaction_id = source.id
    WHERE source.workspace_id = NEW.workspace_id
      AND source.root_id = NEW.root_id
      AND source.status = 'active'
      AND source.type = 'expense'
      AND split.budget_id IS NOT NULL;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS transaction_budget_reversal ON public.transactions;
CREATE TRIGGER transaction_budget_reversal
AFTER INSERT ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.apply_budget_reversal();

-- Expose bounded, authorized transaction history with filters applied before LIMIT.
DROP FUNCTION IF EXISTS public.list_transactions(jsonb);
CREATE FUNCTION public.list_transactions(p_request jsonb)
RETURNS TABLE(
  transaction_id uuid, type text, amount bigint, signed_amount bigint,
  effective_date date, period_id uuid, note text, account_ids uuid[], root_id uuid,
  version bigint, status text, splits jsonb, created_at timestamptz, member_id uuid
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.type, t.amount,
    coalesce((SELECT sum(le.amount_signed) FROM public.ledger_entries AS le WHERE le.transaction_id = t.id), 0)::bigint,
    t.effective_date, t.period_id, t.note,
    ARRAY(SELECT le.account_id FROM public.ledger_entries AS le WHERE le.transaction_id = t.id ORDER BY le.line_no),
    t.root_id, t.version, t.status,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'category_id', s.category_id, 'category_name', coalesce(c.name, b.name),
      'budget_id', s.budget_id, 'amount', s.amount
    ) ORDER BY s.line_no)
      FROM public.transaction_splits AS s
      LEFT JOIN public.categories AS c ON c.id = s.category_id
      LEFT JOIN public.budgets AS b ON b.id = s.budget_id
      WHERE s.transaction_id = t.id), '[]'::jsonb),
    t.created_at, t.created_by
  FROM public.transactions AS t
  WHERE t.workspace_id = nullif(p_request->>'workspace_id', '')::uuid
    AND public.is_active_workspace_member(t.workspace_id)
    AND (nullif(p_request->>'period_id', '') IS NULL OR t.period_id = (p_request->>'period_id')::uuid)
    AND (nullif(p_request->>'budget_id', '') IS NULL OR EXISTS (
      SELECT 1 FROM public.transaction_splits AS filter_split
      WHERE filter_split.transaction_id = t.id
        AND filter_split.budget_id = (p_request->>'budget_id')::uuid
    ))
    AND (nullif(p_request->>'type', '') IS NULL OR t.type = p_request->>'type')
    AND (nullif(p_request->>'before_date', '') IS NULL OR t.effective_date < (p_request->>'before_date')::date
      OR (t.effective_date = (p_request->>'before_date')::date AND (
        t.created_at < (p_request->>'before_created_at')::timestamptz
        OR (t.created_at = (p_request->>'before_created_at')::timestamptz
          AND t.id < (p_request->>'before_transaction_id')::uuid)
      )))
  ORDER BY t.effective_date DESC, t.created_at DESC, t.id DESC
  LIMIT least(greatest(coalesce((p_request->>'limit')::integer, 50), 1), 100);
$$;

CREATE OR REPLACE FUNCTION public.get_dashboard(p_request jsonb)
RETURNS TABLE(
  period_id uuid, cash bigint, income bigint, expense bigint, unallocated bigint,
  deficit bigint, savings bigint, net_worth bigint, as_of timestamptz
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT o.period_id, o.eligible_cash,
    coalesce((SELECT sum(t.amount)::bigint FROM public.transactions AS t
      WHERE t.workspace_id = (p_request->>'workspace_id')::uuid
        AND t.period_id = o.period_id AND t.type = 'income' AND t.status = 'active'), 0),
    coalesce((SELECT sum(t.amount)::bigint FROM public.transactions AS t
      WHERE t.workspace_id = (p_request->>'workspace_id')::uuid
        AND t.period_id = o.period_id AND t.type = 'expense' AND t.status = 'active'), 0),
    o.unallocated, o.deficit, o.savings, o.eligible_cash, now()
  FROM public.get_budget_overview(p_request) AS o
  WHERE public.is_active_workspace_member((p_request->>'workspace_id')::uuid);
$$;

REVOKE ALL ON FUNCTION public.list_transactions(jsonb), public.get_dashboard(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_transactions(jsonb), public.get_dashboard(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
