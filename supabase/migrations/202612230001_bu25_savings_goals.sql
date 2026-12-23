-- BU-25: workspace savings goals and virtual, period-attributed entries.

CREATE TABLE public.savings_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  target_amount bigint NOT NULL CHECK (target_amount > 0),
  target_date date,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE TABLE public.savings_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  period_id uuid NOT NULL REFERENCES public.periods(id),
  goal_id uuid NOT NULL,
  transaction_id uuid NOT NULL UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE,
  amount_signed bigint NOT NULL CHECK (amount_signed <> 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, goal_id) REFERENCES public.savings_goals(workspace_id, id),
  FOREIGN KEY (workspace_id, period_id) REFERENCES public.periods(workspace_id, id)
);

ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('opening', 'income', 'expense', 'transfer', 'reversal', 'adjustment',
    'budget_allocation', 'budget_transfer', 'savings_deposit', 'savings_withdrawal'));

ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals FORCE ROW LEVEL SECURITY;
ALTER TABLE public.savings_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_entries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.savings_goals, public.savings_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.savings_goals, public.savings_entries TO authenticated;

DROP POLICY IF EXISTS savings_goals_member_read ON public.savings_goals;
CREATE POLICY savings_goals_member_read ON public.savings_goals
  FOR SELECT TO authenticated
  USING (public.is_active_workspace_member(workspace_id));

DROP POLICY IF EXISTS savings_entries_member_read ON public.savings_entries;
CREATE POLICY savings_entries_member_read ON public.savings_entries
  FOR SELECT TO authenticated
  USING (public.is_active_workspace_member(workspace_id));

CREATE INDEX savings_entries_goal_period_idx
  ON public.savings_entries(workspace_id, goal_id, period_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.save_savings_goal(p_request jsonb)
RETURNS TABLE(goal_id uuid, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_goal uuid := nullif(p_request->>'goal_id', '')::uuid;
  v_name text := btrim(p_request->>'name');
  v_target_text text := p_request->>'target_amount';
  v_target_numeric numeric;
  v_target bigint;
  v_target_date date := nullif(p_request->>'target_date', '')::date;
  v_version bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace)
     OR EXISTS (SELECT 1 FROM public.workspaces AS w WHERE w.id = v_workspace AND w.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_name IS NULL OR char_length(v_name) NOT BETWEEN 1 AND 120
     OR v_target_text IS NULL OR v_target_text !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  v_target_numeric := v_target_text::numeric;
  IF v_target_numeric <= 0 OR v_target_numeric > 9223372036854775807 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;
  v_target := v_target_numeric::bigint;

  PERFORM 1 FROM public.workspaces AS w WHERE w.id = v_workspace FOR UPDATE;
  IF v_goal IS NULL THEN
    INSERT INTO public.savings_goals(workspace_id, name, target_amount, target_date)
    VALUES (v_workspace, v_name, v_target, v_target_date)
    RETURNING id, version INTO v_goal, v_version;
  ELSE
    UPDATE public.savings_goals AS g
    SET name = v_name, target_amount = v_target, target_date = v_target_date,
        version = g.version + 1
    WHERE g.id = v_goal AND g.workspace_id = v_workspace
    RETURNING g.version INTO v_version;
    IF v_version IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  END IF;
  RETURN QUERY SELECT v_goal, v_version;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_savings_goals(p_request jsonb)
RETURNS TABLE(goal_id uuid, name text, target_amount bigint, target_date date, balance bigint)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT g.id, g.name, g.target_amount, g.target_date,
         coalesce(sum(e.amount_signed), 0)::bigint
  FROM public.savings_goals AS g
  LEFT JOIN public.savings_entries AS e ON e.goal_id = g.id
  WHERE g.workspace_id = nullif(p_request->>'workspace_id', '')::uuid
    AND public.is_active_workspace_member(g.workspace_id)
  GROUP BY g.id, g.name, g.target_amount, g.target_date, g.created_at
  ORDER BY g.created_at, g.id;
$$;

CREATE OR REPLACE FUNCTION public.list_savings_entries(p_request jsonb)
RETURNS TABLE(entry_id uuid, transaction_id uuid, effective_date date, amount_signed bigint)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT e.id, e.transaction_id, t.effective_date, e.amount_signed
  FROM public.savings_entries AS e
  JOIN public.transactions AS t ON t.id = e.transaction_id
  WHERE e.workspace_id = nullif(p_request->>'workspace_id', '')::uuid
    AND e.goal_id = nullif(p_request->>'goal_id', '')::uuid
    AND public.is_active_workspace_member(e.workspace_id)
  ORDER BY t.effective_date DESC, t.created_at DESC, e.id DESC
  LIMIT least(greatest(coalesce(nullif(p_request->>'limit', '')::integer, 50), 1), 100);
$$;

CREATE OR REPLACE FUNCTION public.allocate_savings(p_request jsonb)
RETURNS TABLE(transaction_id uuid, goal_id uuid, amount bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_goal uuid := nullif(p_request->>'goal_id', '')::uuid;
  v_amount_text text := p_request->>'amount';
  v_amount_numeric numeric;
  v_amount bigint;
  v_key text := nullif(p_request->>'idempotency_key', '');
  v_date date;
  v_period uuid;
  v_available bigint;
  v_tx uuid;
  v_old_type text;
  v_old_amount bigint;
  v_old_goal uuid;
  v_old_entry bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_key IS NULL OR char_length(v_key) > 200 OR v_amount_text IS NULL OR v_amount_text !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  v_amount_numeric := v_amount_text::numeric;
  IF v_amount_numeric <= 0 OR v_amount_numeric > 9223372036854775807 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  v_amount := v_amount_numeric::bigint;

  PERFORM 1 FROM public.workspaces AS w WHERE w.id = v_workspace AND w.archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.savings_goals AS g WHERE g.id = v_goal AND g.workspace_id = v_workspace) THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  SELECT (now() AT TIME ZONE w.timezone)::date INTO v_date
  FROM public.workspaces AS w WHERE w.id = v_workspace;
  SELECT p.id INTO v_period FROM public.periods AS p
  WHERE p.workspace_id = v_workspace AND p.status = 'open'
    AND v_date BETWEEN p.start_date AND p.end_date;
  IF v_period IS NULL THEN RAISE EXCEPTION 'INVALID_PERIOD'; END IF;

  SELECT t.id, t.type, t.amount INTO v_tx, v_old_type, v_old_amount
  FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NOT NULL THEN
    SELECT e.goal_id, e.amount_signed INTO v_old_goal, v_old_entry
    FROM public.savings_entries AS e WHERE e.transaction_id = v_tx;
    IF v_old_type IS DISTINCT FROM 'savings_deposit' OR v_old_amount IS DISTINCT FROM v_amount
       OR v_old_goal IS DISTINCT FROM v_goal OR v_old_entry IS DISTINCT FROM v_amount THEN
      RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN QUERY SELECT v_tx, v_goal, v_amount;
    RETURN;
  END IF;

  SELECT o.available INTO v_available FROM public.get_budget_overview(
    jsonb_build_object('workspace_id', v_workspace, 'period_id', v_period)
  ) AS o;
  IF coalesce(v_available, 0) < v_amount THEN RAISE EXCEPTION 'INSUFFICIENT_FUNDS'; END IF;
  INSERT INTO public.transactions(workspace_id, type, effective_date, amount, idempotency_key, created_by)
  VALUES (v_workspace, 'savings_deposit', v_date, v_amount, v_key, auth.uid())
  RETURNING id INTO v_tx;
  INSERT INTO public.savings_entries(workspace_id, period_id, goal_id, transaction_id, amount_signed)
  VALUES (v_workspace, v_period, v_goal, v_tx, v_amount);
  RETURN QUERY SELECT v_tx, v_goal, v_amount;
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_savings(p_request jsonb)
RETURNS TABLE(transaction_id uuid, goal_id uuid, amount bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_goal uuid := nullif(p_request->>'goal_id', '')::uuid;
  v_amount_text text := p_request->>'amount';
  v_amount_numeric numeric;
  v_amount bigint;
  v_key text := nullif(p_request->>'idempotency_key', '');
  v_date date;
  v_period uuid;
  v_balance bigint;
  v_tx uuid;
  v_old_type text;
  v_old_amount bigint;
  v_old_goal uuid;
  v_old_entry bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_key IS NULL OR char_length(v_key) > 200 OR v_amount_text IS NULL OR v_amount_text !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  v_amount_numeric := v_amount_text::numeric;
  IF v_amount_numeric <= 0 OR v_amount_numeric > 9223372036854775807 THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  v_amount := v_amount_numeric::bigint;

  PERFORM 1 FROM public.workspaces AS w WHERE w.id = v_workspace AND w.archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.savings_goals AS g WHERE g.id = v_goal AND g.workspace_id = v_workspace) THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  SELECT (now() AT TIME ZONE w.timezone)::date INTO v_date
  FROM public.workspaces AS w WHERE w.id = v_workspace;
  SELECT p.id INTO v_period FROM public.periods AS p
  WHERE p.workspace_id = v_workspace AND p.status = 'open'
    AND v_date BETWEEN p.start_date AND p.end_date;
  IF v_period IS NULL THEN RAISE EXCEPTION 'INVALID_PERIOD'; END IF;

  SELECT t.id, t.type, t.amount INTO v_tx, v_old_type, v_old_amount
  FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NOT NULL THEN
    SELECT e.goal_id, e.amount_signed INTO v_old_goal, v_old_entry
    FROM public.savings_entries AS e WHERE e.transaction_id = v_tx;
    IF v_old_type IS DISTINCT FROM 'savings_withdrawal' OR v_old_amount IS DISTINCT FROM v_amount
       OR v_old_goal IS DISTINCT FROM v_goal OR v_old_entry IS DISTINCT FROM -v_amount THEN
      RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN QUERY SELECT v_tx, v_goal, v_amount;
    RETURN;
  END IF;

  SELECT coalesce(sum(e.amount_signed), 0)::bigint INTO v_balance
  FROM public.savings_entries AS e WHERE e.workspace_id = v_workspace AND e.goal_id = v_goal;
  IF v_balance < v_amount THEN RAISE EXCEPTION 'INSUFFICIENT_SAVINGS'; END IF;
  INSERT INTO public.transactions(workspace_id, type, effective_date, amount, idempotency_key, created_by)
  VALUES (v_workspace, 'savings_withdrawal', v_date, v_amount, v_key, auth.uid())
  RETURNING id INTO v_tx;
  INSERT INTO public.savings_entries(workspace_id, period_id, goal_id, transaction_id, amount_signed)
  VALUES (v_workspace, v_period, v_goal, v_tx, -v_amount);
  RETURN QUERY SELECT v_tx, v_goal, v_amount;
END;
$$;

CREATE OR REPLACE FUNCTION public.reverse_transaction(p_request jsonb)
RETURNS TABLE(root_id uuid, reversal_id uuid, version bigint, status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_root uuid := (p_request->>'root_id')::uuid;
  v_reason text := nullif(btrim(p_request->>'reason'), '');
  v_current public.transactions%ROWTYPE;
  v_reversal uuid := gen_random_uuid();
  v_version bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace)
     OR EXISTS (SELECT 1 FROM public.workspaces AS w WHERE w.id = v_workspace AND w.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_root IS NULL OR v_reason IS NULL OR char_length(v_reason) > 500 THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  SELECT t.* INTO v_current
  FROM public.transactions AS t
  WHERE t.workspace_id = v_workspace AND t.root_id = v_root AND t.status = 'active'
  ORDER BY t.version DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR v_current.type IN ('opening', 'reversal') THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;

  v_version := v_current.version + 1;
  INSERT INTO public.transactions(
    id, root_id, workspace_id, type, effective_date, amount, note,
    idempotency_key, created_by, version, status
  ) VALUES (
    v_reversal, v_root, v_workspace, 'reversal', v_current.effective_date,
    v_current.amount, v_reason, 'reverse:' || v_reversal::text,
    auth.uid(), v_version, 'active'
  );
  INSERT INTO public.ledger_entries(transaction_id, line_no, workspace_id, account_id, amount_signed)
  SELECT v_reversal, le.line_no, le.workspace_id, le.account_id, -le.amount_signed
  FROM public.ledger_entries AS le WHERE le.transaction_id = v_current.id;
  UPDATE public.accounts AS a
  SET version = a.version + 1
  WHERE a.id IN (SELECT le.account_id FROM public.ledger_entries AS le WHERE le.transaction_id = v_current.id);
  INSERT INTO public.savings_entries(workspace_id, period_id, goal_id, transaction_id, amount_signed)
  SELECT e.workspace_id, v_current.period_id, e.goal_id, v_reversal, -e.amount_signed
  FROM public.savings_entries AS e WHERE e.transaction_id = v_current.id;
  UPDATE public.transactions SET status = 'reversed' WHERE id = v_current.id;
  INSERT INTO public.audit_events(workspace_id, actor_id, action, entity_id, version)
  VALUES (v_workspace, auth.uid(), 'transaction.reversed', v_root, v_version);
  RETURN QUERY SELECT v_root, v_reversal, v_version, 'reversed'::text;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_budget_overview(p_request jsonb)
RETURNS TABLE(period_id uuid, version bigint, eligible_cash bigint, savings bigint,
              unallocated bigint, available bigint, deficit bigint, budgets jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_period uuid := nullif(p_request->>'period_id', '')::uuid;
  v_period_version bigint;
  v_cash bigint;
  v_reserved bigint;
  v_savings bigint;
  v_deficit bigint;
  v_unallocated bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT p.version INTO v_period_version FROM public.periods AS p
  WHERE p.id = v_period AND p.workspace_id = v_workspace;
  IF v_period_version IS NULL THEN RAISE EXCEPTION 'INVALID_PERIOD'; END IF;

  SELECT coalesce(sum(greatest(x.balance, 0)), 0)::bigint INTO v_cash
  FROM (
    SELECT a.id, coalesce(sum(le.amount_signed), 0)::bigint AS balance
    FROM public.accounts AS a
    LEFT JOIN public.ledger_entries AS le ON le.account_id = a.id
    WHERE a.workspace_id = v_workspace AND a.period_id = v_period
      AND a.archived_at IS NULL AND a.type IN ('cash', 'bank', 'e_wallet')
    GROUP BY a.id
  ) AS x;
  SELECT coalesce(sum(greatest(x.balance, 0)), 0)::bigint,
         coalesce(sum(greatest(-x.balance, 0)), 0)::bigint
  INTO v_reserved, v_deficit
  FROM (
    SELECT b.id, coalesce(sum(be.amount_signed), 0)::bigint AS balance
    FROM public.budgets AS b
    LEFT JOIN public.budget_entries AS be ON be.budget_id = b.id AND be.period_id = v_period
    WHERE b.workspace_id = v_workspace GROUP BY b.id
  ) AS x;
  SELECT coalesce(sum(greatest(x.balance, 0)), 0)::bigint INTO v_savings
  FROM (
    SELECT g.id, coalesce(sum(se.amount_signed), 0)::bigint AS balance
    FROM public.savings_goals AS g
    LEFT JOIN public.savings_entries AS se ON se.goal_id = g.id
    WHERE g.workspace_id = v_workspace GROUP BY g.id
  ) AS x;
  v_unallocated := v_cash - v_reserved - v_savings;
  RETURN QUERY SELECT v_period, v_period_version, v_cash, v_savings, v_unallocated,
    greatest(v_unallocated, 0)::bigint, v_deficit,
    coalesce((
      SELECT jsonb_agg(items.item ORDER BY items.name, items.budget_id)
      FROM (
        SELECT b.id AS budget_id, b.name,
          jsonb_build_object('budget_id', b.id, 'name', b.name,
            'category_id', b.category_id, 'category_name', c.name,
            'rollover_rule', b.rollover_rule, 'opening', 0,
            'allocated', coalesce(sum(CASE WHEN be.kind IN ('allocation','transfer_in','transfer_out') THEN be.amount_signed ELSE 0 END),0),
            'spent', coalesce(sum(CASE WHEN be.kind = 'spend' THEN -be.amount_signed ELSE 0 END),0),
            'balance', coalesce(sum(be.amount_signed),0)) AS item
        FROM public.budgets AS b LEFT JOIN public.categories AS c ON c.id = b.category_id
        LEFT JOIN public.budget_entries AS be ON be.budget_id = b.id AND be.period_id = v_period
        WHERE b.workspace_id = v_workspace
        GROUP BY b.id, b.name, b.category_id, c.name, b.rollover_rule
      ) AS items
    ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.save_savings_goal(jsonb), public.list_savings_goals(jsonb),
  public.list_savings_entries(jsonb), public.allocate_savings(jsonb), public.withdraw_savings(jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_savings_goal(jsonb), public.list_savings_goals(jsonb),
  public.list_savings_entries(jsonb), public.allocate_savings(jsonb), public.withdraw_savings(jsonb)
  TO authenticated;
NOTIFY pgrst, 'reload schema';
