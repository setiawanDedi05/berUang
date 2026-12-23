-- BU-28: retain voice items even when the spoken budget does not match a workspace budget.
ALTER TABLE public.transaction_splits
  DROP CONSTRAINT IF EXISTS transaction_splits_category_or_budget_check;
ALTER TABLE public.transaction_splits
  ADD CONSTRAINT transaction_splits_category_or_budget_check
  CHECK (category_id IS NOT NULL OR budget_id IS NOT NULL OR item_name IS NOT NULL);

CREATE OR REPLACE FUNCTION public.enforce_single_manual_expense_split()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid;
  v_key text;
  v_type text;
  v_split_count integer;
  v_voice_request boolean;
BEGIN
  SELECT t.workspace_id, t.idempotency_key, t.type
    INTO v_workspace, v_key, v_type
  FROM public.transactions AS t WHERE t.id = NEW.transaction_id;
  IF v_type = 'expense' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.voice_post_requests AS r
      WHERE r.workspace_id = v_workspace AND r.idempotency_key = v_key
    ) INTO v_voice_request;
    IF NEW.category_id IS NULL AND NEW.budget_id IS NULL
       AND (NEW.item_name IS NULL OR NOT v_voice_request) THEN
      RAISE EXCEPTION 'INVALID_SPLIT';
    END IF;
    SELECT count(*) INTO v_split_count FROM public.transaction_splits AS s WHERE s.transaction_id = NEW.transaction_id;
    IF v_split_count > 1
       AND NOT EXISTS (SELECT 1 FROM public.receipt_post_requests AS r WHERE r.workspace_id = v_workspace AND r.idempotency_key = v_key)
       AND NOT v_voice_request THEN
      RAISE EXCEPTION 'INVALID_SPLIT';
    END IF;
  END IF;
  RETURN NEW;
END; $$;

-- Keep unbudgeted item lines restricted to the confirmed voice posting RPC.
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
    IF v_type = 'expense' AND v_category IS NULL AND v_budget IS NULL AND
       (v_item_name IS NULL OR NOT EXISTS (
         SELECT 1 FROM public.voice_post_requests AS r
         WHERE r.workspace_id = v_workspace AND r.idempotency_key = v_key
       )) THEN
      RAISE EXCEPTION 'INVALID_SPLIT';
    END IF;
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

CREATE OR REPLACE FUNCTION public.post_voice_transaction(p_request jsonb)
RETURNS TABLE(transaction_id uuid, account_id uuid, account_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_account uuid := nullif(p_request->>'account_id', '')::uuid;
  v_amount_text text := p_request->>'amount';
  v_amount numeric;
  v_date text := p_request->>'effective_date';
  v_key text := nullif(p_request->>'idempotency_key', '');
  v_items jsonb := p_request->'items';
  v_item jsonb;
  v_item_amount numeric;
  v_item_name text;
  v_budget uuid;
  v_total numeric := 0;
  v_splits jsonb := '[]'::jsonb;
  v_fingerprint text;
  v_existing_fingerprint text;
  v_tx uuid;
  v_version bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_key IS NULL OR v_amount_text !~ '^[0-9]+$' OR coalesce(jsonb_typeof(v_items), '') <> 'array'
     OR jsonb_array_length(v_items) < 1 OR jsonb_array_length(v_items) > 50
     OR coalesce(v_date, '') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  v_amount := v_amount_text::numeric;
  IF v_amount <= 0 OR v_amount > 9223372036854775807 OR to_char(to_date(v_date, 'YYYY-MM-DD'), 'YYYY-MM-DD') <> v_date THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_items)
  LOOP
    v_item_name := nullif(btrim(v_item->>'label'), '');
    IF v_item_name IS NULL OR char_length(v_item_name) > 120 OR (v_item->>'amount') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'INVALID_SPLIT';
    END IF;
    v_item_amount := (v_item->>'amount')::numeric;
    v_budget := nullif(v_item->>'budget_id', '')::uuid;
    IF v_item_amount <= 0 OR v_item_amount > 9223372036854775807
       OR (v_budget IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM public.budgets AS b WHERE b.id = v_budget AND b.workspace_id = v_workspace
       )) THEN
      RAISE EXCEPTION 'INVALID_SPLIT';
    END IF;
    v_total := v_total + v_item_amount;
    v_splits := v_splits || jsonb_build_array(jsonb_build_object(
      'category_id', NULL, 'budget_id', v_budget, 'item_name', v_item_name, 'amount', v_item->>'amount'
    ));
  END LOOP;
  IF v_total <> v_amount THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;

  v_fingerprint := md5(jsonb_build_object(
    'workspace_id', v_workspace, 'account_id', v_account, 'effective_date', v_date,
    'amount', v_amount_text, 'note', nullif(btrim(p_request->>'note'), ''), 'items', v_items
  )::text);
  SELECT t.id, vt.request_fingerprint INTO v_tx, v_existing_fingerprint
  FROM public.transactions AS t
  LEFT JOIN public.voice_transactions AS vt ON vt.transaction_id = t.id
  WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NOT NULL THEN
    IF v_existing_fingerprint IS DISTINCT FROM v_fingerprint THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
    RETURN QUERY SELECT v_tx, v_account,
      (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account AND a.workspace_id = v_workspace);
    RETURN;
  END IF;

  INSERT INTO public.voice_post_requests(workspace_id, idempotency_key, request_fingerprint)
    VALUES (v_workspace, v_key, v_fingerprint);
  SELECT p.transaction_id, p.account_version INTO v_tx, v_version
  FROM public.post_transaction(jsonb_build_object(
    'workspace_id', v_workspace, 'account_id', v_account, 'type', 'expense',
    'amount', v_amount_text, 'effective_date', v_date, 'idempotency_key', v_key,
    'note', nullif(btrim(p_request->>'note'), ''), 'splits', v_splits
  )) AS p;
  INSERT INTO public.voice_transactions(transaction_id, workspace_id, request_fingerprint)
    VALUES (v_tx, v_workspace, v_fingerprint);
  DELETE FROM public.voice_post_requests WHERE workspace_id = v_workspace AND idempotency_key = v_key;
  RETURN QUERY SELECT v_tx, v_account, v_version;
EXCEPTION WHEN unique_violation THEN
  SELECT t.id, vt.request_fingerprint INTO v_tx, v_existing_fingerprint
  FROM public.transactions AS t
  LEFT JOIN public.voice_transactions AS vt ON vt.transaction_id = t.id
  WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NULL THEN RAISE; END IF;
  IF v_existing_fingerprint IS DISTINCT FROM v_fingerprint THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  RETURN QUERY SELECT v_tx, v_account,
    (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account AND a.workspace_id = v_workspace);
END; $$;

REVOKE ALL ON FUNCTION public.post_voice_transaction(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_voice_transaction(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
