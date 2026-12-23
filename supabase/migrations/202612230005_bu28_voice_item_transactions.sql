-- BU-28 voice entry: allow multi-budget item lines only through its confirmed RPC.
CREATE TABLE public.voice_post_requests (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  request_fingerprint text NOT NULL,
  PRIMARY KEY (workspace_id, idempotency_key)
);
ALTER TABLE public.voice_post_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.voice_post_requests FROM PUBLIC, anon, authenticated;

CREATE TABLE public.voice_transactions (
  transaction_id uuid PRIMARY KEY REFERENCES public.transactions(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  request_fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.voice_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.voice_transactions FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_single_manual_expense_split()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid;
  v_key text;
  v_type text;
  v_split_count integer;
BEGIN
  SELECT t.workspace_id, t.idempotency_key, t.type
    INTO v_workspace, v_key, v_type
  FROM public.transactions AS t WHERE t.id = NEW.transaction_id;
  IF v_type = 'expense' THEN
    SELECT count(*) INTO v_split_count FROM public.transaction_splits AS s WHERE s.transaction_id = NEW.transaction_id;
    IF v_split_count > 1
       AND NOT EXISTS (SELECT 1 FROM public.receipt_post_requests AS r WHERE r.workspace_id = v_workspace AND r.idempotency_key = v_key)
       AND NOT EXISTS (SELECT 1 FROM public.voice_post_requests AS r WHERE r.workspace_id = v_workspace AND r.idempotency_key = v_key) THEN
      RAISE EXCEPTION 'INVALID_SPLIT';
    END IF;
  END IF;
  RETURN NEW;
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
    IF v_item_name IS NULL OR char_length(v_item_name) > 120 OR (v_item->>'amount') !~ '^[0-9]+$'
       OR nullif(v_item->>'budget_id', '') IS NULL THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    v_item_amount := (v_item->>'amount')::numeric;
    v_budget := (v_item->>'budget_id')::uuid;
    IF v_item_amount <= 0 OR v_item_amount > 9223372036854775807
       OR NOT EXISTS (SELECT 1 FROM public.budgets AS b WHERE b.id = v_budget AND b.workspace_id = v_workspace) THEN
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
