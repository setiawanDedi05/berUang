-- BU-11: budget envelopes, allocations and transfers.

CREATE TABLE IF NOT EXISTS public.budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  category_id uuid REFERENCES public.categories(id),
  rollover_rule text NOT NULL DEFAULT 'carry' CHECK (rollover_rule IN ('carry', 'reset')),
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, name)
);

ALTER TABLE public.periods
  ADD CONSTRAINT periods_workspace_id_id_key UNIQUE (workspace_id, id);

CREATE TABLE IF NOT EXISTS public.budget_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  transaction_id uuid NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  period_id uuid NOT NULL REFERENCES public.periods(id),
  budget_id uuid NOT NULL,
  line_no integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('allocation', 'transfer_in', 'transfer_out', 'spend')),
  amount_signed bigint NOT NULL CHECK (amount_signed <> 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (transaction_id, line_no),
  FOREIGN KEY (workspace_id, budget_id) REFERENCES public.budgets(workspace_id, id),
  FOREIGN KEY (workspace_id, period_id) REFERENCES public.periods(workspace_id, id)
);

ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('opening', 'income', 'expense', 'transfer', 'reversal', 'adjustment', 'budget_allocation', 'budget_transfer'));

ALTER TABLE public.transaction_splits
  DROP CONSTRAINT IF EXISTS transaction_splits_budget_id_fkey;

ALTER TABLE public.transaction_splits
  ADD CONSTRAINT transaction_splits_budget_scope_fkey
  FOREIGN KEY (workspace_id, budget_id) REFERENCES public.budgets(workspace_id, id);

ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.budget_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_entries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.budgets, public.budget_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.budgets, public.budget_entries TO authenticated;

DROP POLICY IF EXISTS budgets_member_read ON public.budgets;
CREATE POLICY budgets_member_read ON public.budgets
  FOR SELECT TO authenticated
  USING (public.is_active_workspace_member(workspace_id));

DROP POLICY IF EXISTS budget_entries_member_read ON public.budget_entries;
CREATE POLICY budget_entries_member_read ON public.budget_entries
  FOR SELECT TO authenticated
  USING (public.is_active_workspace_member(workspace_id));

CREATE OR REPLACE FUNCTION public.save_budget(p_request jsonb)
RETURNS TABLE(budget_id uuid, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_budget uuid := nullif(p_request->>'budget_id', '')::uuid;
  v_category uuid := nullif(p_request->>'category_id', '')::uuid;
  v_name text := btrim(p_request->>'name');
  v_rollover text := coalesce(nullif(p_request->>'rollover_rule', ''), 'carry');
  v_version bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace)
     OR EXISTS (SELECT 1 FROM public.workspaces WHERE id = v_workspace AND archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_name IS NULL OR v_name = '' OR v_rollover NOT IN ('carry', 'reset') THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  IF v_category IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.categories AS c
    WHERE c.id = v_category AND c.workspace_id = v_workspace
  ) THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;

  PERFORM 1 FROM public.workspaces AS w WHERE w.id = v_workspace FOR UPDATE;
  IF v_budget IS NULL THEN
    INSERT INTO public.budgets(workspace_id, name, category_id, rollover_rule)
    VALUES (v_workspace, v_name, v_category, v_rollover)
    RETURNING id, version INTO v_budget, v_version;
  ELSE
    UPDATE public.budgets AS b
    SET name = v_name,
        category_id = v_category,
        rollover_rule = v_rollover,
        version = b.version + 1
    WHERE b.id = v_budget AND b.workspace_id = v_workspace
    RETURNING b.version INTO v_version;
    IF v_version IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  END IF;

  UPDATE public.workspaces AS w
  SET version = w.version + 1
  WHERE w.id = v_workspace
  RETURNING w.version INTO v_version;
  RETURN QUERY SELECT v_budget, v_version;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'DUPLICATE_BUDGET';
END; $$;

CREATE OR REPLACE FUNCTION public.get_budget_overview(p_request jsonb)
RETURNS TABLE(
  period_id uuid,
  version bigint,
  eligible_cash bigint,
  savings bigint,
  unallocated bigint,
  available bigint,
  deficit bigint,
  budgets jsonb
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_period uuid := nullif(p_request->>'period_id', '')::uuid;
  v_period_version bigint;
  v_cash bigint;
  v_reserved bigint;
  v_deficit bigint;
  v_unallocated bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT p.version INTO v_period_version
  FROM public.periods AS p
  WHERE p.id = v_period AND p.workspace_id = v_workspace;
  IF v_period_version IS NULL THEN RAISE EXCEPTION 'INVALID_PERIOD'; END IF;

  SELECT coalesce(sum(greatest(coalesce(x.balance, 0), 0)), 0)::bigint
  INTO v_cash
  FROM (
    SELECT a.id, coalesce(sum(le.amount_signed), 0)::bigint AS balance
    FROM public.accounts AS a
    LEFT JOIN public.ledger_entries AS le ON le.account_id = a.id
    WHERE a.workspace_id = v_workspace
      AND a.archived_at IS NULL
      AND a.type IN ('cash', 'bank', 'e_wallet')
    GROUP BY a.id
  ) AS x;

  SELECT coalesce(sum(greatest(coalesce(e.balance, 0), 0)), 0)::bigint,
         coalesce(sum(greatest(coalesce(-e.balance, 0), 0)), 0)::bigint
  INTO v_reserved, v_deficit
  FROM (
    SELECT b.id, coalesce(sum(be.amount_signed), 0)::bigint AS balance
    FROM public.budgets AS b
    LEFT JOIN public.budget_entries AS be
      ON be.budget_id = b.id AND be.period_id = v_period
    WHERE b.workspace_id = v_workspace
    GROUP BY b.id
  ) AS e;
  v_unallocated := v_cash - v_reserved;

  RETURN QUERY
  SELECT v_period,
         v_period_version,
         v_cash,
         0::bigint,
         v_unallocated,
         greatest(v_unallocated, 0)::bigint,
         v_deficit,
         coalesce((
           SELECT jsonb_agg(items.item ORDER BY items.name, items.budget_id)
           FROM (
             SELECT
               b.id AS budget_id,
               b.name,
               jsonb_build_object(
                 'budget_id', b.id,
                 'name', b.name,
                 'category_id', b.category_id,
                 'category_name', c.name,
                 'rollover_rule', b.rollover_rule,
                 'opening', 0,
                 'allocated', coalesce(sum(CASE WHEN be.kind IN ('allocation', 'transfer_in', 'transfer_out') THEN be.amount_signed ELSE 0 END), 0),
                 'spent', coalesce(sum(CASE WHEN be.kind = 'spend' THEN -be.amount_signed ELSE 0 END), 0),
                 'balance', coalesce(sum(be.amount_signed), 0)
               ) AS item
             FROM public.budgets AS b
             LEFT JOIN public.categories AS c ON c.id = b.category_id
             LEFT JOIN public.budget_entries AS be
               ON be.budget_id = b.id AND be.period_id = v_period
             WHERE b.workspace_id = v_workspace
             GROUP BY b.id, b.name, b.category_id, c.name, b.rollover_rule
           ) AS items
         ), '[]'::jsonb);
END; $$;

CREATE OR REPLACE FUNCTION public.get_dashboard(p_request jsonb)
RETURNS TABLE(
  period_id uuid,
  cash bigint,
  income bigint,
  expense bigint,
  unallocated bigint,
  deficit bigint,
  savings bigint,
  net_worth bigint,
  as_of timestamptz
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT o.period_id,
    o.eligible_cash,
    coalesce(sum(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0)::bigint,
    coalesce(sum(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0)::bigint,
    o.unallocated,
    o.deficit,
    o.savings,
    o.eligible_cash,
    now()
  FROM public.get_budget_overview(p_request) AS o
  LEFT JOIN public.transactions AS t
    ON t.workspace_id = (p_request->>'workspace_id')::uuid
   AND t.period_id = o.period_id
   AND t.status = 'active'
  GROUP BY o.period_id, o.eligible_cash, o.unallocated, o.deficit, o.savings;
$$;

CREATE OR REPLACE FUNCTION public.allocate_budget(p_request jsonb)
RETURNS TABLE(transaction_id uuid, budget_id uuid, amount bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_period uuid := nullif(p_request->>'period_id', '')::uuid;
  v_budget uuid := nullif(p_request->>'budget_id', '')::uuid;
  v_amount_text text := p_request->>'amount';
  v_amount bigint;
  v_key text := nullif(p_request->>'idempotency_key', '');
  v_available bigint;
  v_tx uuid;
  v_date date;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_amount_text IS NULL OR v_amount_text !~ '^[0-9]+$' OR v_key IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  v_amount := v_amount_text::bigint;
  IF v_amount <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  PERFORM 1 FROM public.workspaces AS w WHERE w.id = v_workspace AND w.archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT p.start_date INTO v_date FROM public.periods AS p
  WHERE p.id = v_period AND p.workspace_id = v_workspace AND p.status = 'open';
  IF v_date IS NULL THEN RAISE EXCEPTION 'INVALID_PERIOD'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.budgets WHERE id = v_budget AND workspace_id = v_workspace) THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE workspace_id = v_workspace AND idempotency_key = v_key) THEN
    SELECT t.id INTO v_tx FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
    RETURN QUERY SELECT v_tx, v_budget, v_amount;
    RETURN;
  END IF;
  SELECT o.available INTO v_available
  FROM public.get_budget_overview(jsonb_build_object('workspace_id', v_workspace, 'period_id', v_period)) AS o;
  IF coalesce(v_available, 0) < v_amount THEN RAISE EXCEPTION 'INSUFFICIENT_FUNDS'; END IF;
  INSERT INTO public.transactions(workspace_id, type, effective_date, amount, idempotency_key, created_by)
  VALUES (v_workspace, 'budget_allocation', v_date, v_amount, v_key, auth.uid())
  RETURNING id INTO v_tx;
  INSERT INTO public.budget_entries(workspace_id, transaction_id, period_id, budget_id, line_no, kind, amount_signed)
  VALUES (v_workspace, v_tx, v_period, v_budget, 1, 'allocation', v_amount);
  RETURN QUERY SELECT v_tx, v_budget, v_amount;
EXCEPTION WHEN unique_violation THEN
  SELECT t.id INTO v_tx FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NULL THEN RAISE; END IF;
  RETURN QUERY SELECT v_tx, v_budget, v_amount;
END; $$;

CREATE OR REPLACE FUNCTION public.transfer_budget(p_request jsonb)
RETURNS TABLE(transaction_id uuid, source_budget_id uuid, destination_budget_id uuid, amount bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_period uuid := nullif(p_request->>'period_id', '')::uuid;
  v_source uuid := nullif(p_request->>'source_budget_id', '')::uuid;
  v_destination uuid := nullif(p_request->>'destination_budget_id', '')::uuid;
  v_amount_text text := p_request->>'amount';
  v_amount bigint;
  v_key text := nullif(p_request->>'idempotency_key', '');
  v_source_balance bigint;
  v_tx uuid;
  v_date date;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_source IS NULL OR v_destination IS NULL OR v_source = v_destination OR v_key IS NULL
     OR v_amount_text IS NULL OR v_amount_text !~ '^[0-9]+$' THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  v_amount := v_amount_text::bigint;
  IF v_amount <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  PERFORM 1 FROM public.workspaces AS w WHERE w.id = v_workspace AND w.archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT p.start_date INTO v_date FROM public.periods AS p
  WHERE p.id = v_period AND p.workspace_id = v_workspace AND p.status = 'open';
  IF v_date IS NULL THEN RAISE EXCEPTION 'INVALID_PERIOD'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.budgets WHERE id = v_source AND workspace_id = v_workspace)
     OR NOT EXISTS (SELECT 1 FROM public.budgets WHERE id = v_destination AND workspace_id = v_workspace) THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE workspace_id = v_workspace AND idempotency_key = v_key) THEN
    SELECT t.id INTO v_tx FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
    RETURN QUERY SELECT v_tx, v_source, v_destination, v_amount;
    RETURN;
  END IF;
  SELECT coalesce(sum(be.amount_signed), 0)::bigint INTO v_source_balance
  FROM public.budget_entries AS be
  WHERE be.workspace_id = v_workspace AND be.period_id = v_period AND be.budget_id = v_source;
  IF v_source_balance < v_amount THEN RAISE EXCEPTION 'INSUFFICIENT_FUNDS'; END IF;
  INSERT INTO public.transactions(workspace_id, type, effective_date, amount, idempotency_key, created_by)
  VALUES (v_workspace, 'budget_transfer', v_date, v_amount, v_key, auth.uid())
  RETURNING id INTO v_tx;
  INSERT INTO public.budget_entries(workspace_id, transaction_id, period_id, budget_id, line_no, kind, amount_signed)
  VALUES
    (v_workspace, v_tx, v_period, v_source, 1, 'transfer_out', -v_amount),
    (v_workspace, v_tx, v_period, v_destination, 2, 'transfer_in', v_amount);
  RETURN QUERY SELECT v_tx, v_source, v_destination, v_amount;
EXCEPTION WHEN unique_violation THEN
  SELECT t.id INTO v_tx FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NULL THEN RAISE; END IF;
  RETURN QUERY SELECT v_tx, v_source, v_destination, v_amount;
END; $$;

REVOKE ALL ON FUNCTION public.save_budget(jsonb), public.get_budget_overview(jsonb), public.get_dashboard(jsonb), public.allocate_budget(jsonb), public.transfer_budget(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_budget(jsonb), public.get_budget_overview(jsonb), public.get_dashboard(jsonb), public.allocate_budget(jsonb), public.transfer_budget(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
