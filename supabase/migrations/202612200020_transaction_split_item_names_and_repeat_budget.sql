-- Keep purchase item details per split and allow multiple lines for one budget.
ALTER TABLE public.transaction_splits
  ADD COLUMN IF NOT EXISTS item_name text;

ALTER TABLE public.transaction_splits
  DROP CONSTRAINT IF EXISTS transaction_splits_item_name_check;
ALTER TABLE public.transaction_splits
  ADD CONSTRAINT transaction_splits_item_name_check
  CHECK (item_name IS NULL OR (btrim(item_name) <> '' AND char_length(item_name) <= 120));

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
  v_item_name text;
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
  IF v_type = 'expense' AND jsonb_array_length(v_splits) = 0 THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
  IF v_type = 'income' AND jsonb_array_length(v_splits) > 0 THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;

  FOR v_split IN SELECT value FROM jsonb_array_elements(v_splits)
  LOOP
    v_category := nullif(v_split->>'category_id', '')::uuid;
    v_budget := nullif(v_split->>'budget_id', '')::uuid;
    v_item_name := nullif(btrim(v_split->>'item_name'), '');
    IF v_type = 'expense' AND v_category IS NULL AND v_budget IS NULL THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    IF v_item_name IS NOT NULL AND char_length(v_item_name) > 120 THEN RAISE EXCEPTION 'INVALID_ITEM_NAME'; END IF;
    IF v_type = 'expense' AND v_category IS NOT NULL AND (SELECT count(*) FROM jsonb_array_elements(v_splits) AS item(value) WHERE item.value->>'category_id' = v_category::text) > 1 THEN
      RAISE EXCEPTION 'DUPLICATE_SPLIT_CATEGORY';
    END IF;
    IF (v_split->>'amount') !~ '^[0-9]+$' THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    v_split_amount_numeric := (v_split->>'amount')::numeric;
    IF v_split_amount_numeric <= 0 OR v_split_amount_numeric > 9223372036854775807 THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    IF v_category IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.categories AS c WHERE c.id = v_category AND c.workspace_id = v_workspace) THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    IF v_budget IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.budgets AS b WHERE b.id = v_budget AND b.workspace_id = v_workspace) THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    v_split_total := v_split_total + v_split_amount_numeric;
  END LOOP;
  v_amount := v_amount_numeric::bigint;
  IF v_type = 'expense' AND v_split_total <> v_amount_numeric THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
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
    INSERT INTO public.transaction_splits(transaction_id, line_no, workspace_id, category_id, budget_id, item_name, amount)
    VALUES (v_tx, v_line_no, v_workspace, nullif(v_split->>'category_id', '')::uuid,
      nullif(v_split->>'budget_id', '')::uuid, nullif(btrim(v_split->>'item_name'), ''),
      (v_split->>'amount')::bigint);
  END LOOP;
  UPDATE public.accounts AS a SET version = a.version + 1 WHERE a.id = v_account RETURNING a.version INTO v_version;
  RETURN QUERY SELECT v_tx, v_account, v_version;
EXCEPTION WHEN unique_violation THEN
  SELECT t.id INTO v_tx FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NULL THEN RAISE; END IF;
  RETURN QUERY SELECT v_tx, v_account, (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account);
END; $$;

CREATE OR REPLACE FUNCTION public.list_transactions(p_request jsonb)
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
      'budget_id', s.budget_id, 'item_name', s.item_name, 'amount', s.amount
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
      WHERE filter_split.transaction_id = t.id AND filter_split.budget_id = (p_request->>'budget_id')::uuid
    ))
    AND (nullif(p_request->>'type', '') IS NULL OR t.type = p_request->>'type')
    AND (nullif(p_request->>'before_date', '') IS NULL OR t.effective_date < (p_request->>'before_date')::date
      OR (t.effective_date = (p_request->>'before_date')::date AND (
        t.created_at < (p_request->>'before_created_at')::timestamptz
        OR (t.created_at = (p_request->>'before_created_at')::timestamptz AND t.id < (p_request->>'before_transaction_id')::uuid)
      )))
  ORDER BY t.effective_date DESC, t.created_at DESC, t.id DESC
  LIMIT least(greatest(coalesce((p_request->>'limit')::integer, 50), 1), 100);
$$;

CREATE OR REPLACE FUNCTION public.get_transaction(p_request jsonb)
RETURNS TABLE(
  transaction_id uuid, type text, amount bigint, effective_date date, period_id uuid,
  note text, account_ids uuid[], root_id uuid, version bigint, status text,
  splits jsonb, created_at timestamptz
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.type, t.amount, t.effective_date, t.period_id, t.note,
    ARRAY(SELECT DISTINCT le.account_id FROM public.ledger_entries AS le WHERE le.transaction_id = t.id),
    t.root_id, t.version, t.status,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'category_id', s.category_id, 'category_name', coalesce(c.name, b.name),
      'budget_id', s.budget_id, 'item_name', s.item_name, 'amount', s.amount
    ) ORDER BY s.line_no)
      FROM public.transaction_splits AS s
      LEFT JOIN public.categories AS c ON c.id = s.category_id
      LEFT JOIN public.budgets AS b ON b.id = s.budget_id
      WHERE s.transaction_id = t.id), '[]'::jsonb), t.created_at
  FROM public.transactions AS t
  WHERE t.id = coalesce(nullif(p_request->>'transaction_id', '')::uuid, nullif(p_request->>'root_id', '')::uuid)
    AND t.workspace_id = nullif(p_request->>'workspace_id', '')::uuid
    AND public.is_active_workspace_member(t.workspace_id);
$$;

REVOKE ALL ON FUNCTION public.post_transaction(jsonb), public.list_transactions(jsonb), public.get_transaction(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_transaction(jsonb), public.list_transactions(jsonb), public.get_transaction(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
