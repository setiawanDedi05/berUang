-- BU-09: reconcile an account from a locked observed balance.

ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('opening', 'income', 'expense', 'transfer', 'reversal', 'adjustment'));

CREATE OR REPLACE FUNCTION public.reconcile_account(p_request jsonb)
RETURNS TABLE(
  account_id uuid,
  account_version bigint,
  adjustment_transaction_id uuid,
  adjustment_amount bigint
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_account uuid := (p_request->>'account_id')::uuid;
  v_expected text := p_request->>'expected_version';
  v_observed_text text := p_request->>'observed_balance';
  v_observed numeric;
  v_current numeric;
  v_delta numeric;
  v_reason text := nullif(btrim(p_request->>'reason'), '');
  v_version bigint;
  v_tx uuid;
  v_key text := p_request->>'idempotency_key';
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace)
     OR EXISTS (SELECT 1 FROM public.workspaces WHERE id = v_workspace AND archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_account IS NULL OR v_key IS NULL OR v_key = ''
     OR v_observed_text IS NULL OR v_observed_text !~ '^-?[0-9]+$'
     OR v_reason IS NULL OR length(v_reason) > 500 THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  v_observed := v_observed_text::numeric;
  IF v_observed < -9223372036854775808 OR v_observed > 9223372036854775807 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.transactions AS t
    WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key
  ) THEN
    SELECT t.id INTO v_tx FROM public.transactions AS t
    WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
    RETURN QUERY SELECT v_account,
      (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account),
      v_tx, NULL::bigint;
    RETURN;
  END IF;

  SELECT a.version INTO v_version
  FROM public.accounts AS a
  WHERE a.id = v_account AND a.workspace_id = v_workspace AND a.archived_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF v_expected IS NOT NULL AND v_expected <> v_version::text THEN
    RAISE EXCEPTION 'STALE_VERSION';
  END IF;

  SELECT COALESCE(sum(le.amount_signed), 0) INTO v_current
  FROM public.ledger_entries AS le WHERE le.account_id = v_account;
  v_delta := v_observed - v_current;
  IF v_delta = 0 THEN
    RETURN QUERY SELECT v_account, v_version, NULL::uuid, 0::bigint;
    RETURN;
  END IF;

  v_tx := gen_random_uuid();
  INSERT INTO public.transactions(
    id, workspace_id, type, effective_date, amount, note,
    idempotency_key, created_by, root_id, version, status
  ) VALUES (
    v_tx, v_workspace, 'adjustment', current_date, abs(v_delta)::bigint,
    v_reason, v_key, auth.uid(), v_tx, 1, 'active'
  );
  INSERT INTO public.ledger_entries(transaction_id, line_no, workspace_id, account_id, amount_signed)
  VALUES (v_tx, 1, v_workspace, v_account, v_delta::bigint);
  UPDATE public.accounts AS a SET version = a.version + 1
  WHERE a.id = v_account RETURNING a.version INTO v_version;
  INSERT INTO public.audit_events(workspace_id, actor_id, action, entity_id, version)
  VALUES (v_workspace, auth.uid(), 'account.reconciled', v_tx, v_version);
  RETURN QUERY SELECT v_account, v_version, v_tx, v_delta::bigint;
EXCEPTION WHEN unique_violation THEN
  SELECT t.id INTO v_tx FROM public.transactions AS t
  WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NULL THEN RAISE; END IF;
  RETURN QUERY SELECT v_account,
    (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account),
    v_tx, NULL::bigint;
END; $$;

REVOKE ALL ON FUNCTION public.reconcile_account(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_account(jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
