-- BU-05: atomic, idempotent opening balance posting.
CREATE OR REPLACE FUNCTION public.post_transaction(p_request jsonb)
RETURNS TABLE(transaction_id uuid, account_id uuid, account_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_workspace uuid := (p_request->>'workspace_id')::uuid; v_account uuid := (p_request->>'account_id')::uuid;
  v_amount_text text := p_request->>'amount'; v_amount bigint; v_key text := p_request->>'idempotency_key';
  v_date date := (p_request->>'effective_date')::date; v_tx uuid; v_version bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id=v_workspace AND m.user_id=auth.uid() AND m.role='owner' AND m.status='active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF p_request->>'type' <> 'opening' OR v_key IS NULL OR v_key = '' OR v_amount_text !~ '^[0-9]+$' THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  v_amount := v_amount_text::bigint;
  IF v_amount <= 0 OR v_date IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  SELECT t.id INTO v_tx FROM transactions t WHERE t.workspace_id=v_workspace AND t.idempotency_key=v_key;
  IF v_tx IS NOT NULL THEN RETURN QUERY SELECT v_tx, v_account, (SELECT a.version FROM accounts a WHERE a.id=v_account); RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id=v_account AND a.workspace_id=v_workspace AND a.archived_at IS NULL) THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  INSERT INTO transactions(workspace_id,type,effective_date,amount,idempotency_key,created_by) VALUES(v_workspace,'opening',v_date,v_amount,v_key,auth.uid()) RETURNING id INTO v_tx;
  INSERT INTO ledger_entries(transaction_id,line_no,workspace_id,account_id,amount_signed) VALUES(v_tx,1,v_workspace,v_account,v_amount);
  UPDATE accounts SET version=version+1 WHERE id=v_account RETURNING version INTO v_version;
  RETURN QUERY SELECT v_tx,v_account,v_version;
EXCEPTION WHEN unique_violation THEN
  SELECT t.id INTO v_tx FROM transactions t WHERE t.workspace_id=v_workspace AND t.idempotency_key=v_key;
  IF v_tx IS NULL THEN RAISE; END IF;
  RETURN QUERY SELECT v_tx,v_account,(SELECT a.version FROM accounts a WHERE a.id=v_account);
END; $$;
REVOKE ALL ON FUNCTION public.post_transaction(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.post_transaction(jsonb) TO authenticated;
