-- BU-06/BU-11: expense splits use budgets instead of categories.

ALTER TABLE public.budgets
  ALTER COLUMN category_id DROP NOT NULL;

ALTER TABLE public.transaction_splits
  ALTER COLUMN category_id DROP NOT NULL;

ALTER TABLE public.transaction_splits
  DROP CONSTRAINT IF EXISTS transaction_splits_category_or_budget_check;
ALTER TABLE public.transaction_splits
  ADD CONSTRAINT transaction_splits_category_or_budget_check
  CHECK (category_id IS NOT NULL OR budget_id IS NOT NULL);

CREATE OR REPLACE FUNCTION public.save_budget(p_request jsonb)
RETURNS TABLE(budget_id uuid, workspace_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_budget uuid := nullif(p_request->>'budget_id', '')::uuid;
  v_name text := btrim(p_request->>'name');
  v_rollover text := coalesce(nullif(p_request->>'rollover_rule', ''), 'carry');
  v_version bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace)
     OR EXISTS (SELECT 1 FROM public.workspaces WHERE id = v_workspace AND archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_name IS NULL OR v_name = '' OR v_rollover NOT IN ('carry', 'reset') THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  PERFORM 1 FROM public.workspaces AS w WHERE w.id = v_workspace FOR UPDATE;
  IF v_budget IS NULL THEN
    INSERT INTO public.budgets(workspace_id, name, rollover_rule)
    VALUES (v_workspace, v_name, v_rollover)
    RETURNING id INTO v_budget;
  ELSE
    UPDATE public.budgets AS b
    SET name = v_name, rollover_rule = v_rollover, version = b.version + 1
    WHERE b.id = v_budget AND b.workspace_id = v_workspace;
    IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  END IF;
  UPDATE public.workspaces AS w SET version = w.version + 1 WHERE w.id = v_workspace RETURNING w.version INTO v_version;
  RETURN QUERY SELECT v_budget, v_version;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'DUPLICATE_BUDGET';
END; $$;

CREATE OR REPLACE FUNCTION public.post_transaction(p_request jsonb)
RETURNS TABLE(transaction_id uuid, account_id uuid, account_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_account uuid := (p_request->>'account_id')::uuid;
  v_type text := p_request->>'type';
  v_amount_text text := p_request->>'amount';
  v_amount_numeric numeric;
  v_amount bigint;
  v_key text := p_request->>'idempotency_key';
  v_date date := (p_request->>'effective_date')::date;
  v_note text := nullif(btrim(p_request->>'note'), '');
  v_splits jsonb := COALESCE(p_request->'splits', '[]'::jsonb);
  v_split jsonb;
  v_split_total numeric := 0;
  v_split_amount_numeric numeric;
  v_category uuid;
  v_budget uuid;
  v_tx uuid;
  v_version bigint;
  v_line_no integer := 0;
  v_account_type text;
  v_credit_limit numeric;
  v_current_balance numeric;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_type NOT IN ('opening', 'income', 'expense') OR v_key IS NULL OR v_key = ''
     OR v_amount_text !~ '^[0-9]+$' THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  v_amount_numeric := v_amount_text::numeric;
  IF v_amount_numeric <= 0 OR v_amount_numeric > 9223372036854775807
     OR v_date IS NULL OR length(v_note) > 500 OR jsonb_typeof(v_splits) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;
  IF v_type IN ('income', 'expense') AND jsonb_array_length(v_splits) = 0 THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;

  FOR v_split IN SELECT value FROM jsonb_array_elements(v_splits)
  LOOP
    v_category := nullif(v_split->>'category_id', '')::uuid;
    v_budget := nullif(v_split->>'budget_id', '')::uuid;
    IF v_type = 'income' AND (v_category IS NULL OR v_budget IS NOT NULL) THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    IF v_type = 'expense' AND (
      (v_category IS NULL AND v_budget IS NULL) OR
      (v_category IS NOT NULL AND v_budget IS NOT NULL)
    ) THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    IF (v_split->>'amount') !~ '^[0-9]+$' THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    IF v_type = 'income' AND (SELECT count(*) FROM jsonb_array_elements(v_splits) AS item(value) WHERE item.value->>'category_id' = v_category::text) > 1 THEN
      RAISE EXCEPTION 'DUPLICATE_SPLIT_CATEGORY';
    END IF;
    IF v_type = 'expense' AND v_budget IS NOT NULL AND (SELECT count(*) FROM jsonb_array_elements(v_splits) AS item(value) WHERE item.value->>'budget_id' = v_budget::text) > 1 THEN
      RAISE EXCEPTION 'DUPLICATE_SPLIT_BUDGET';
    END IF;
    IF v_type = 'expense' AND v_category IS NOT NULL AND (SELECT count(*) FROM jsonb_array_elements(v_splits) AS item(value) WHERE item.value->>'category_id' = v_category::text) > 1 THEN
      RAISE EXCEPTION 'DUPLICATE_SPLIT_CATEGORY';
    END IF;
    v_split_amount_numeric := (v_split->>'amount')::numeric;
    IF v_split_amount_numeric <= 0 OR v_split_amount_numeric > 9223372036854775807 THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    IF v_category IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.categories AS c WHERE c.id = v_category AND c.workspace_id = v_workspace) THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    IF v_budget IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.budgets AS b WHERE b.id = v_budget AND b.workspace_id = v_workspace) THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    v_split_total := v_split_total + v_split_amount_numeric;
  END LOOP;
  v_amount := v_amount_numeric::bigint;
  IF v_type IN ('income', 'expense') AND v_split_total <> v_amount_numeric THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
  IF v_type = 'opening' AND jsonb_array_length(v_splits) > 0 THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF EXISTS (SELECT 1 FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key) THEN
    SELECT t.id INTO v_tx FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
    RETURN QUERY SELECT v_tx, v_account, (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account); RETURN;
  END IF;

  SELECT a.type, a.credit_limit, a.version INTO v_account_type, v_credit_limit, v_version
  FROM public.accounts AS a WHERE a.id = v_account AND a.workspace_id = v_workspace AND a.archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  SELECT COALESCE(sum(le.amount_signed), 0) INTO v_current_balance FROM public.ledger_entries AS le WHERE le.account_id = v_account;
  IF v_type = 'expense' AND v_account_type = 'credit' AND (v_credit_limit IS NULL OR v_current_balance - v_amount_numeric < -v_credit_limit) THEN RAISE EXCEPTION 'CREDIT_LIMIT_EXCEEDED'; END IF;
  IF v_type = 'expense' AND v_account_type <> 'credit' AND v_current_balance < v_amount_numeric THEN RAISE EXCEPTION 'INSUFFICIENT_FUNDS'; END IF;
  IF v_type = 'opening' AND NOT EXISTS (SELECT 1 FROM public.memberships AS m WHERE m.workspace_id = v_workspace AND m.user_id = auth.uid() AND m.role = 'owner' AND m.status = 'active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  INSERT INTO public.transactions(workspace_id, type, effective_date, amount, note, idempotency_key, created_by)
  VALUES (v_workspace, v_type, v_date, v_amount, v_note, v_key, auth.uid()) RETURNING id INTO v_tx;
  INSERT INTO public.ledger_entries(transaction_id, line_no, workspace_id, account_id, amount_signed)
  VALUES (v_tx, 1, v_workspace, v_account, CASE WHEN v_type = 'expense' THEN -v_amount ELSE v_amount END);
  FOR v_split IN SELECT value FROM jsonb_array_elements(v_splits)
  LOOP
    v_line_no := v_line_no + 1;
    INSERT INTO public.transaction_splits(transaction_id, line_no, workspace_id, category_id, budget_id, amount)
    VALUES (v_tx, v_line_no, v_workspace, nullif(v_split->>'category_id', '')::uuid, nullif(v_split->>'budget_id', '')::uuid, (v_split->>'amount')::bigint);
  END LOOP;
  UPDATE public.accounts AS a SET version = a.version + 1 WHERE a.id = v_account RETURNING a.version INTO v_version;
  RETURN QUERY SELECT v_tx, v_account, v_version;
EXCEPTION WHEN unique_violation THEN
  SELECT t.id INTO v_tx FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NULL THEN RAISE; END IF;
  RETURN QUERY SELECT v_tx, v_account, (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account);
END; $$;

DROP FUNCTION IF EXISTS public.list_transactions(jsonb);
CREATE OR REPLACE FUNCTION public.list_transactions(p_request jsonb)
RETURNS TABLE(transaction_id uuid, type text, amount bigint, effective_date date, period_id uuid, note text, account_ids uuid[], root_id uuid, version bigint, status text, splits jsonb)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.type, t.amount, t.effective_date, t.period_id, t.note,
    ARRAY(SELECT le.account_id FROM public.ledger_entries AS le WHERE le.transaction_id = t.id ORDER BY le.line_no),
    t.root_id, t.version, t.status,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('category_id', s.category_id, 'category_name', coalesce(c.name, b.name), 'budget_id', s.budget_id, 'amount', s.amount) ORDER BY s.line_no)
      FROM public.transaction_splits AS s
      LEFT JOIN public.categories AS c ON c.id = s.category_id
      LEFT JOIN public.budgets AS b ON b.id = s.budget_id
      WHERE s.transaction_id = t.id), '[]'::jsonb)
  FROM public.transactions AS t
  WHERE t.workspace_id = (p_request->>'workspace_id')::uuid AND public.is_active_workspace_member(t.workspace_id)
  ORDER BY t.effective_date DESC, t.created_at DESC LIMIT 50;
$$;

DROP FUNCTION IF EXISTS public.get_transaction(jsonb);
CREATE OR REPLACE FUNCTION public.get_transaction(p_request jsonb)
RETURNS TABLE(transaction_id uuid, type text, amount bigint, effective_date date, period_id uuid, note text, account_ids uuid[], root_id uuid, version bigint, status text, splits jsonb, created_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.type, t.amount, t.effective_date, t.period_id, t.note,
    ARRAY(SELECT DISTINCT le.account_id FROM public.ledger_entries AS le WHERE le.transaction_id = t.id),
    t.root_id, t.version, t.status,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('category_id', s.category_id, 'category_name', coalesce(c.name, b.name), 'budget_id', s.budget_id, 'amount', s.amount) ORDER BY s.line_no)
      FROM public.transaction_splits AS s
      LEFT JOIN public.categories AS c ON c.id = s.category_id
      LEFT JOIN public.budgets AS b ON b.id = s.budget_id
      WHERE s.transaction_id = t.id), '[]'::jsonb), t.created_at
  FROM public.transactions AS t
  WHERE t.id = coalesce(nullif(p_request->>'transaction_id', '')::uuid, nullif(p_request->>'root_id', '')::uuid)
    AND public.is_active_workspace_member(t.workspace_id);
$$;

REVOKE ALL ON FUNCTION public.post_transaction(jsonb), public.list_transactions(jsonb), public.get_transaction(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_transaction(jsonb), public.list_transactions(jsonb), public.get_transaction(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
