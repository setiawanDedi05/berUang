-- BU-07: atomic transfer between two active accounts in one workspace.
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('opening', 'income', 'expense', 'transfer'));

CREATE OR REPLACE FUNCTION public.transfer_accounts(p_request jsonb)
RETURNS TABLE(
  transaction_id uuid,
  source_account_id uuid,
  destination_account_id uuid,
  source_version bigint,
  destination_version bigint
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_source uuid := (p_request->>'source_account_id')::uuid;
  v_destination uuid := (p_request->>'destination_account_id')::uuid;
  v_amount_text text := p_request->>'amount';
  v_amount_numeric numeric;
  v_amount bigint;
  v_key text := p_request->>'idempotency_key';
  v_date date := (p_request->>'effective_date')::date;
  v_note text := nullif(btrim(p_request->>'note'), '');
  v_tx uuid;
  v_source_type text;
  v_destination_type text;
  v_source_limit numeric;
  v_destination_limit numeric;
  v_source_balance numeric;
  v_source_version bigint;
  v_destination_version bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_source IS NULL OR v_destination IS NULL OR v_source = v_destination
     OR v_key IS NULL OR v_key = '' OR v_amount_text !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  v_amount_numeric := v_amount_text::numeric;
  IF v_amount_numeric <= 0 OR v_amount_numeric > 9223372036854775807
     OR v_date IS NULL OR length(v_note) > 500 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;
  v_amount := v_amount_numeric::bigint;

  IF EXISTS (
    SELECT 1 FROM public.transactions AS t
    WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key
  ) THEN
    SELECT t.id INTO v_tx
    FROM public.transactions AS t
    WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
    RETURN QUERY
    SELECT
      v_tx,
      (SELECT le.account_id FROM public.ledger_entries AS le WHERE le.transaction_id = v_tx ORDER BY le.line_no LIMIT 1),
      (SELECT le.account_id FROM public.ledger_entries AS le WHERE le.transaction_id = v_tx ORDER BY le.line_no DESC LIMIT 1),
      (SELECT a.version FROM public.accounts AS a WHERE a.id = v_source),
      (SELECT a.version FROM public.accounts AS a WHERE a.id = v_destination);
    RETURN;
  END IF;

  IF v_source < v_destination THEN
    SELECT a.type, a.credit_limit, a.version
    INTO v_source_type, v_source_limit, v_source_version
    FROM public.accounts AS a
    WHERE a.id = v_source AND a.workspace_id = v_workspace AND a.archived_at IS NULL
    FOR UPDATE;
    SELECT a.type, a.credit_limit, a.version
    INTO v_destination_type, v_destination_limit, v_destination_version
    FROM public.accounts AS a
    WHERE a.id = v_destination AND a.workspace_id = v_workspace AND a.archived_at IS NULL
    FOR UPDATE;
  ELSE
    SELECT a.type, a.credit_limit, a.version
    INTO v_destination_type, v_destination_limit, v_destination_version
    FROM public.accounts AS a
    WHERE a.id = v_destination AND a.workspace_id = v_workspace AND a.archived_at IS NULL
    FOR UPDATE;
    SELECT a.type, a.credit_limit, a.version
    INTO v_source_type, v_source_limit, v_source_version
    FROM public.accounts AS a
    WHERE a.id = v_source AND a.workspace_id = v_workspace AND a.archived_at IS NULL
    FOR UPDATE;
  END IF;

  IF v_source_type IS NULL OR v_destination_type IS NULL THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;

  SELECT COALESCE(sum(le.amount_signed), 0)
  INTO v_source_balance
  FROM public.ledger_entries AS le
  WHERE le.account_id = v_source;

  IF v_source_type = 'credit'
     AND (v_source_limit IS NULL OR v_source_balance - v_amount_numeric < -v_source_limit) THEN
    RAISE EXCEPTION 'CREDIT_LIMIT_EXCEEDED';
  END IF;
  IF v_source_type <> 'credit' AND v_source_balance < v_amount_numeric THEN
    RAISE EXCEPTION 'INSUFFICIENT_FUNDS';
  END IF;

  INSERT INTO public.transactions(
    workspace_id, type, effective_date, amount, note, idempotency_key, created_by
  ) VALUES (
    v_workspace, 'transfer', v_date, v_amount, v_note, v_key, auth.uid()
  ) RETURNING id INTO v_tx;

  INSERT INTO public.ledger_entries(transaction_id, line_no, workspace_id, account_id, amount_signed)
  VALUES
    (v_tx, 1, v_workspace, v_source, -v_amount),
    (v_tx, 2, v_workspace, v_destination, v_amount);

  UPDATE public.accounts AS a
  SET version = a.version + 1
  WHERE a.id = v_source
  RETURNING a.version INTO v_source_version;
  UPDATE public.accounts AS a
  SET version = a.version + 1
  WHERE a.id = v_destination
  RETURNING a.version INTO v_destination_version;

  RETURN QUERY SELECT v_tx, v_source, v_destination, v_source_version, v_destination_version;
EXCEPTION WHEN unique_violation THEN
  SELECT t.id INTO v_tx
  FROM public.transactions AS t
  WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NULL THEN RAISE; END IF;
  RETURN QUERY
  SELECT
    v_tx,
    (SELECT le.account_id FROM public.ledger_entries AS le WHERE le.transaction_id = v_tx ORDER BY le.line_no LIMIT 1),
    (SELECT le.account_id FROM public.ledger_entries AS le WHERE le.transaction_id = v_tx ORDER BY le.line_no DESC LIMIT 1),
    (SELECT a.version FROM public.accounts AS a WHERE a.id = v_source),
    (SELECT a.version FROM public.accounts AS a WHERE a.id = v_destination);
END; $$;

REVOKE ALL ON FUNCTION public.transfer_accounts(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_accounts(jsonb) TO authenticated;

DROP FUNCTION IF EXISTS public.list_transactions(jsonb);
CREATE OR REPLACE FUNCTION public.list_transactions(p_request jsonb)
RETURNS TABLE(
  transaction_id uuid,
  type text,
  amount bigint,
  effective_date date,
  note text,
  account_ids uuid[],
  splits jsonb
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT
    t.id,
    t.type,
    t.amount,
    t.effective_date,
    t.note,
    ARRAY(
      SELECT le.account_id
      FROM public.ledger_entries AS le
      WHERE le.transaction_id = t.id
      ORDER BY le.line_no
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
