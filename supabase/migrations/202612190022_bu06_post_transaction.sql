-- BU-06: atomic income/expense posting without budget splits yet.
CREATE OR REPLACE FUNCTION public.post_transaction(p_request jsonb)
RETURNS TABLE(transaction_id uuid, account_id uuid, account_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_account uuid := (p_request->>'account_id')::uuid;
  v_type text := p_request->>'type';
  v_amount_text text := p_request->>'amount';
  v_amount bigint;
  v_key text := p_request->>'idempotency_key';
  v_date date := (p_request->>'effective_date')::date;
  v_tx uuid;
  v_version bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_type NOT IN ('opening', 'income', 'expense') OR v_key IS NULL OR v_key = ''
     OR v_amount_text !~ '^[0-9]+$' THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  v_amount := v_amount_text::bigint;
  IF v_amount <= 0 OR v_date IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF EXISTS (SELECT 1 FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key) THEN
    SELECT t.id INTO v_tx FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
    RETURN QUERY SELECT v_tx, v_account, (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account);
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounts AS a WHERE a.id = v_account AND a.workspace_id = v_workspace AND a.archived_at IS NULL) THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF v_type = 'opening' AND NOT EXISTS (SELECT 1 FROM public.memberships AS m WHERE m.workspace_id = v_workspace AND m.user_id = auth.uid() AND m.role = 'owner' AND m.status = 'active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  INSERT INTO public.transactions(workspace_id, type, effective_date, amount, idempotency_key, created_by)
  VALUES (v_workspace, v_type, v_date, v_amount, v_key, auth.uid()) RETURNING id INTO v_tx;
  INSERT INTO public.ledger_entries(transaction_id, line_no, workspace_id, account_id, amount_signed)
  VALUES (v_tx, 1, v_workspace, v_account, CASE WHEN v_type = 'expense' THEN -v_amount ELSE v_amount END);
  UPDATE public.accounts AS a SET version = a.version + 1 WHERE a.id = v_account RETURNING a.version INTO v_version;
  RETURN QUERY SELECT v_tx, v_account, v_version;
EXCEPTION WHEN unique_violation THEN
  SELECT t.id INTO v_tx FROM public.transactions AS t WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NULL THEN RAISE; END IF;
  RETURN QUERY SELECT v_tx, v_account, (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account);
END; $$;

REVOKE ALL ON FUNCTION public.post_transaction(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_transaction(jsonb) TO authenticated;
