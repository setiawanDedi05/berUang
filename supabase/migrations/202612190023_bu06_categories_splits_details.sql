-- BU-06: categorized splits, optional note, and transaction detail read.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS note text
  CHECK (note IS NULL OR char_length(note) <= 500);

CREATE TABLE IF NOT EXISTS public.transaction_splits (
  transaction_id uuid NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id),
  budget_id uuid,
  amount bigint NOT NULL CHECK (amount > 0),
  PRIMARY KEY (transaction_id, line_no),
  UNIQUE (workspace_id, transaction_id, line_no)
);

ALTER TABLE public.transaction_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_splits FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.transaction_splits FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.transaction_splits TO authenticated;
CREATE POLICY transaction_splits_member_read ON public.transaction_splits
  FOR SELECT TO authenticated
  USING (public.is_active_workspace_member(workspace_id));

CREATE OR REPLACE VIEW public.v_categories AS
SELECT c.id, c.name, c.version
FROM public.categories AS c
WHERE public.is_active_workspace_member(c.workspace_id);

GRANT SELECT ON public.v_categories TO authenticated;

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
  v_note text := nullif(btrim(p_request->>'note'), '');
  v_splits jsonb := COALESCE(p_request->'splits', '[]'::jsonb);
  v_split jsonb;
  v_split_total bigint := 0;
  v_split_amount bigint;
  v_category uuid;
  v_tx uuid;
  v_version bigint;
  v_line_no integer := 0;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_type NOT IN ('opening', 'income', 'expense') OR v_key IS NULL OR v_key = ''
     OR v_amount_text !~ '^[0-9]+$' THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  v_amount := v_amount_text::bigint;
  IF v_amount <= 0 OR v_date IS NULL OR jsonb_typeof(v_splits) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  IF v_type IN ('income', 'expense') AND jsonb_array_length(v_splits) = 0 THEN
    RAISE EXCEPTION 'INVALID_SPLIT';
  END IF;

  FOR v_split IN SELECT value FROM jsonb_array_elements(v_splits)
  LOOP
    v_category := nullif(v_split->>'category_id', '')::uuid;
    IF v_category IS NULL OR (v_split->>'budget_id') IS NOT NULL THEN
      RAISE EXCEPTION 'INVALID_SPLIT';
    END IF;
    IF (v_split->>'amount') !~ '^[0-9]+$' THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    v_split_amount := (v_split->>'amount')::bigint;
    IF v_split_amount <= 0 THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.categories AS c
      WHERE c.id = v_category AND c.workspace_id = v_workspace
    ) THEN RAISE EXCEPTION 'INVALID_SPLIT'; END IF;
    v_split_total := v_split_total + v_split_amount;
  END LOOP;
  IF v_type IN ('income', 'expense') AND v_split_total <> v_amount THEN
    RAISE EXCEPTION 'INVALID_SPLIT';
  END IF;
  IF v_type = 'opening' AND jsonb_array_length(v_splits) > 0 THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.transactions AS t
    WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key
  ) THEN
    SELECT t.id INTO v_tx
    FROM public.transactions AS t
    WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
    RETURN QUERY SELECT v_tx, v_account,
      (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account);
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.accounts AS a
    WHERE a.id = v_account AND a.workspace_id = v_workspace AND a.archived_at IS NULL
  ) THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF v_type = 'opening' AND NOT EXISTS (
    SELECT 1 FROM public.memberships AS m
    WHERE m.workspace_id = v_workspace AND m.user_id = auth.uid()
      AND m.role = 'owner' AND m.status = 'active'
  ) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  INSERT INTO public.transactions(workspace_id, type, effective_date, amount, note, idempotency_key, created_by)
  VALUES (v_workspace, v_type, v_date, v_amount, v_note, v_key, auth.uid())
  RETURNING id INTO v_tx;

  INSERT INTO public.ledger_entries(transaction_id, line_no, workspace_id, account_id, amount_signed)
  VALUES (v_tx, 1, v_workspace, v_account, CASE WHEN v_type = 'expense' THEN -v_amount ELSE v_amount END);

  FOR v_split IN SELECT value FROM jsonb_array_elements(v_splits)
  LOOP
    v_line_no := v_line_no + 1;
    INSERT INTO public.transaction_splits(
      transaction_id, line_no, workspace_id, category_id, budget_id, amount
    ) VALUES (
      v_tx, v_line_no, v_workspace, (v_split->>'category_id')::uuid, NULL,
      (v_split->>'amount')::bigint
    );
  END LOOP;

  UPDATE public.accounts AS a
  SET version = a.version + 1
  WHERE a.id = v_account
  RETURNING a.version INTO v_version;
  RETURN QUERY SELECT v_tx, v_account, v_version;
EXCEPTION WHEN unique_violation THEN
  SELECT t.id INTO v_tx
  FROM public.transactions AS t
  WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
  IF v_tx IS NULL THEN RAISE; END IF;
  RETURN QUERY SELECT v_tx, v_account,
    (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account);
END; $$;

REVOKE ALL ON FUNCTION public.post_transaction(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_transaction(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_transaction(p_request jsonb)
RETURNS TABLE(
  transaction_id uuid,
  type text,
  amount bigint,
  effective_date date,
  note text,
  account_ids uuid[],
  splits jsonb,
  created_at timestamptz
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT
    t.id,
    t.type,
    t.amount,
    t.effective_date,
    t.note,
    ARRAY(
      SELECT DISTINCT le.account_id
      FROM public.ledger_entries AS le
      WHERE le.transaction_id = t.id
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
    ),
    t.created_at
  FROM public.transactions AS t
  WHERE t.id = COALESCE(
    nullif(p_request->>'transaction_id', '')::uuid,
    nullif(p_request->>'root_id', '')::uuid
  )
    AND public.is_active_workspace_member(t.workspace_id);
$$;

REVOKE ALL ON FUNCTION public.get_transaction(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_transaction(jsonb) TO authenticated;
