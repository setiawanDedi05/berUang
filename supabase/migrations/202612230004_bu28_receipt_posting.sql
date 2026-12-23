-- BU-28: keep confirmed receipt data and its budgeted ledger lines in one commit.
CREATE TABLE public.receipts (
  transaction_id uuid PRIMARY KEY REFERENCES public.transactions(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  merchant text,
  object_path text,
  request_fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT receipts_merchant_check CHECK (merchant IS NULL OR (btrim(merchant) <> '' AND char_length(merchant) <= 160))
);

CREATE TABLE public.receipt_items (
  receipt_id uuid NOT NULL REFERENCES public.receipts(transaction_id) ON DELETE CASCADE,
  line_no integer NOT NULL CHECK (line_no > 0),
  item_name text NOT NULL CHECK (btrim(item_name) <> '' AND char_length(item_name) <= 120),
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  amount bigint NOT NULL CHECK (amount > 0),
  budget_id uuid NOT NULL REFERENCES public.budgets(id),
  PRIMARY KEY (receipt_id, line_no),
  CONSTRAINT receipt_items_split_fk FOREIGN KEY (receipt_id, line_no)
    REFERENCES public.transaction_splits(transaction_id, line_no) ON DELETE CASCADE
);

ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY receipts_member_read ON public.receipts FOR SELECT
  USING (public.is_active_workspace_member(workspace_id));
CREATE POLICY receipt_items_member_read ON public.receipt_items FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.receipts AS r
    WHERE r.transaction_id = receipt_items.receipt_id
      AND public.is_active_workspace_member(r.workspace_id)
  ));

REVOKE ALL ON public.receipts, public.receipt_items FROM PUBLIC, anon, authenticated;

-- Only the receipt RPC can open a short-lived allowance for multiple split rows.
CREATE TABLE public.receipt_post_requests (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  request_fingerprint text NOT NULL,
  PRIMARY KEY (workspace_id, idempotency_key)
);
ALTER TABLE public.receipt_post_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.receipt_post_requests FROM PUBLIC, anon, authenticated;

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
    IF v_split_count > 1 AND NOT EXISTS (
      SELECT 1 FROM public.receipt_post_requests AS r
      WHERE r.workspace_id = v_workspace AND r.idempotency_key = v_key
    ) THEN
      RAISE EXCEPTION 'INVALID_SPLIT';
    END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER transaction_splits_single_manual_expense
  AFTER INSERT ON public.transaction_splits
  FOR EACH ROW EXECUTE FUNCTION public.enforce_single_manual_expense_split();

CREATE OR REPLACE FUNCTION public.post_receipt_transaction(p_request jsonb)
RETURNS TABLE(transaction_id uuid, account_id uuid, account_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_receipt jsonb := p_request->'receipt';
  v_items jsonb;
  v_splits jsonb;
  v_item jsonb;
  v_split jsonb;
  v_index integer := 0;
  v_count integer;
  v_amount numeric := 0;
  v_item_amount numeric;
  v_quantity numeric;
  v_budget uuid;
  v_merchant text;
  v_key text := nullif(p_request->>'idempotency_key', '');
  v_fingerprint text;
  v_tx uuid;
  v_account uuid := nullif(p_request->>'account_id', '')::uuid;
  v_version bigint;
  v_existing_fingerprint text;
  v_transaction_request jsonb;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF coalesce(jsonb_typeof(v_receipt), '') <> 'object' OR coalesce(v_receipt->>'confirmed', '') <> 'true'
     OR coalesce(jsonb_typeof(v_receipt->'items'), '') <> 'array' OR jsonb_array_length(v_receipt->'items') = 0
     OR v_key IS NULL THEN RAISE EXCEPTION 'INVALID_RECEIPT'; END IF;
  v_items := v_receipt->'items';
  v_splits := p_request->'splits';
  IF coalesce(jsonb_typeof(v_splits), '') <> 'array' OR jsonb_array_length(v_splits) <> jsonb_array_length(v_items) THEN
    RAISE EXCEPTION 'INVALID_RECEIPT';
  END IF;
  v_merchant := nullif(btrim(v_receipt->>'merchant'), '');
  IF v_merchant IS NOT NULL AND char_length(v_merchant) > 160 THEN RAISE EXCEPTION 'INVALID_RECEIPT'; END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_items)
  LOOP
    v_index := v_index + 1;
    v_split := v_splits->(v_index - 1);
    IF coalesce(nullif(btrim(v_item->>'label'), ''), '') = ''
       OR char_length(btrim(v_item->>'label')) > 120
       OR (v_item->>'amount') !~ '^[0-9]+$'
       OR (v_item->>'quantity') !~ '^[0-9]+([.][0-9]{1,3})?$'
       OR nullif(v_item->>'budget_id', '') IS NULL THEN RAISE EXCEPTION 'INVALID_RECEIPT'; END IF;
    v_item_amount := (v_item->>'amount')::numeric;
    v_quantity := (v_item->>'quantity')::numeric;
    v_budget := (v_item->>'budget_id')::uuid;
    IF v_item_amount <= 0 OR v_item_amount > 9223372036854775807 OR v_quantity <= 0
       OR nullif(v_split->>'budget_id', '')::uuid IS DISTINCT FROM v_budget
       OR (v_split->>'amount')::numeric IS DISTINCT FROM v_item_amount
       OR nullif(btrim(v_split->>'item_name'), '') IS DISTINCT FROM btrim(v_item->>'label')
       OR NOT EXISTS (SELECT 1 FROM public.budgets AS b WHERE b.id = v_budget AND b.workspace_id = v_workspace) THEN
      RAISE EXCEPTION 'INVALID_RECEIPT';
    END IF;
    v_amount := v_amount + v_item_amount;
  END LOOP;
  IF v_amount <> (p_request->>'amount')::numeric THEN RAISE EXCEPTION 'INVALID_RECEIPT'; END IF;

  v_fingerprint := md5(jsonb_build_object(
    'workspace_id', v_workspace,
    'account_id', v_account,
    'effective_date', p_request->>'effective_date',
    'amount', p_request->>'amount',
    'note', p_request->>'note',
    'splits', v_splits,
    'receipt', v_receipt
  )::text);
  SELECT t.id, r.request_fingerprint INTO v_tx, v_existing_fingerprint
  FROM public.transactions AS t
  LEFT JOIN public.receipts AS r ON r.transaction_id = t.id
  WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NOT NULL THEN
    IF v_existing_fingerprint IS DISTINCT FROM v_fingerprint THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
    RETURN QUERY SELECT v_tx, v_account,
      (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account AND a.workspace_id = v_workspace);
    RETURN;
  END IF;

  INSERT INTO public.receipt_post_requests(workspace_id, idempotency_key, request_fingerprint)
    VALUES (v_workspace, v_key, v_fingerprint);
  v_transaction_request := p_request - 'receipt';
  SELECT p.transaction_id, p.account_version INTO v_tx, v_version
  FROM public.post_transaction(v_transaction_request) AS p;
  INSERT INTO public.receipts(transaction_id, workspace_id, merchant, request_fingerprint)
    VALUES (v_tx, v_workspace, v_merchant, v_fingerprint);
  v_index := 0;
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_items)
  LOOP
    v_index := v_index + 1;
    INSERT INTO public.receipt_items(receipt_id, line_no, item_name, quantity, amount, budget_id)
      VALUES (v_tx, v_index, btrim(v_item->>'label'), (v_item->>'quantity')::numeric,
        (v_item->>'amount')::bigint, (v_item->>'budget_id')::uuid);
  END LOOP;
  DELETE FROM public.receipt_post_requests
  WHERE workspace_id = v_workspace AND idempotency_key = v_key;
  RETURN QUERY SELECT v_tx, v_account, v_version;
EXCEPTION WHEN unique_violation THEN
  SELECT t.id, r.request_fingerprint INTO v_tx, v_existing_fingerprint
  FROM public.transactions AS t
  LEFT JOIN public.receipts AS r ON r.transaction_id = t.id
  WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NULL THEN RAISE; END IF;
  IF v_existing_fingerprint IS DISTINCT FROM v_fingerprint THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  RETURN QUERY SELECT v_tx, v_account,
    (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account AND a.workspace_id = v_workspace);
END; $$;

CREATE OR REPLACE FUNCTION public.get_receipt(p_request jsonb)
RETURNS TABLE(receipt_id uuid, transaction_id uuid, merchant text, items jsonb, has_photo boolean)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT r.transaction_id, r.transaction_id, r.merchant,
    coalesce((SELECT jsonb_agg(jsonb_build_object(
      'label', ri.item_name, 'quantity', ri.quantity::text, 'amount', ri.amount,
      'budget_id', ri.budget_id
    ) ORDER BY ri.line_no) FROM public.receipt_items AS ri WHERE ri.receipt_id = r.transaction_id), '[]'::jsonb),
    r.object_path IS NOT NULL
  FROM public.receipts AS r
  WHERE r.transaction_id = nullif(p_request->>'receipt_id', '')::uuid
    AND r.workspace_id = nullif(p_request->>'workspace_id', '')::uuid
    AND public.is_active_workspace_member(r.workspace_id);
$$;

REVOKE ALL ON FUNCTION public.post_receipt_transaction(jsonb), public.get_receipt(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_receipt_transaction(jsonb), public.get_receipt(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
