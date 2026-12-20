-- BU-08: transaction version chain, reversal, revision and audit trail.

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS root_id uuid,
  ADD COLUMN IF NOT EXISTS version bigint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

UPDATE public.transactions SET root_id = id WHERE root_id IS NULL;
ALTER TABLE public.transactions ALTER COLUMN root_id SET DEFAULT gen_random_uuid();
ALTER TABLE public.transactions ALTER COLUMN root_id SET NOT NULL;
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_status_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_status_check
  CHECK (status IN ('active', 'superseded', 'reversed'));

ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('opening', 'income', 'expense', 'transfer', 'reversal'));

CREATE INDEX IF NOT EXISTS transactions_root_version_idx
  ON public.transactions(workspace_id, root_id, version DESC);

CREATE TABLE IF NOT EXISTS public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id),
  actor_id uuid REFERENCES auth.users(id),
  action text NOT NULL,
  entity_id uuid NOT NULL,
  version bigint NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.audit_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.audit_events TO authenticated;
DROP POLICY IF EXISTS audit_events_member_read ON public.audit_events;
CREATE POLICY audit_events_member_read ON public.audit_events FOR SELECT TO authenticated
  USING (public.is_active_workspace_member(workspace_id));

CREATE OR REPLACE FUNCTION public.list_audit_events(p_request jsonb)
RETURNS TABLE(
  id uuid,
  occurred_at timestamptz,
  action text,
  local_entity_id uuid,
  version bigint,
  actor_id uuid
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT e.id, e.occurred_at, e.action, e.entity_id, e.version, e.actor_id
  FROM public.audit_events AS e
  WHERE e.workspace_id = (p_request->>'workspace_id')::uuid
    AND public.is_active_workspace_member(e.workspace_id)
    AND (
      nullif(p_request->>'root_id', '') IS NULL
      OR EXISTS (
        SELECT 1 FROM public.transactions AS t
        WHERE t.id = e.entity_id AND t.root_id = (p_request->>'root_id')::uuid
      )
      OR e.entity_id = (p_request->>'root_id')::uuid
    )
  ORDER BY e.occurred_at DESC, e.id DESC
  LIMIT LEAST(GREATEST(COALESCE((p_request->>'limit')::integer, 50), 1), 100);
$$;

REVOKE ALL ON FUNCTION public.list_audit_events(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_audit_events(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.reverse_transaction(p_request jsonb)
RETURNS TABLE(root_id uuid, reversal_id uuid, version bigint, status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_root uuid := (p_request->>'root_id')::uuid;
  v_reason text := nullif(btrim(p_request->>'reason'), '');
  v_current public.transactions%ROWTYPE;
  v_reversal uuid := gen_random_uuid();
  v_version bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace)
     OR EXISTS (SELECT 1 FROM public.workspaces WHERE id = v_workspace AND archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_root IS NULL OR v_reason IS NULL OR length(v_reason) > 500 THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;

  SELECT t.* INTO v_current
  FROM public.transactions AS t
  WHERE t.workspace_id = v_workspace AND t.root_id = v_root AND t.status = 'active'
  ORDER BY t.version DESC
  LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR v_current.type IN ('opening', 'reversal') THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;

  v_version := v_current.version + 1;
  INSERT INTO public.transactions(
    id, root_id, workspace_id, type, effective_date, amount, note,
    idempotency_key, created_by, version, status
  ) VALUES (
    v_reversal, v_root, v_workspace, 'reversal', v_current.effective_date,
    v_current.amount, v_reason, 'reverse:' || v_reversal::text,
    auth.uid(), v_version, 'active'
  );

  INSERT INTO public.ledger_entries(transaction_id, line_no, workspace_id, account_id, amount_signed)
  SELECT v_reversal, le.line_no, le.workspace_id, le.account_id, -le.amount_signed
  FROM public.ledger_entries AS le WHERE le.transaction_id = v_current.id;
  UPDATE public.accounts AS a
  SET version = a.version + 1
  WHERE a.id IN (SELECT le.account_id FROM public.ledger_entries AS le WHERE le.transaction_id = v_current.id);
  UPDATE public.transactions SET status = 'reversed' WHERE id = v_current.id;

  INSERT INTO public.audit_events(workspace_id, actor_id, action, entity_id, version)
  VALUES (v_workspace, auth.uid(), 'transaction.reversed', v_root, v_version);
  RETURN QUERY SELECT v_root, v_reversal, v_version, 'reversed'::text;
END; $$;

CREATE OR REPLACE FUNCTION public.revise_transaction(p_request jsonb)
RETURNS TABLE(transaction_id uuid, root_id uuid, version bigint, reversal_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := (p_request->>'workspace_id')::uuid;
  v_root uuid := (p_request->>'root_id')::uuid;
  v_reason text := nullif(btrim(p_request->>'reason'), '');
  v_replacement jsonb := p_request->'replacement';
  v_operation text := v_replacement->>'operation';
  v_payload jsonb := v_replacement->'payload';
  v_current public.transactions%ROWTYPE;
  v_reversal uuid := gen_random_uuid();
  v_new uuid;
  v_version bigint;
  v_key text := 'revise:' || gen_random_uuid()::text;
  v_request jsonb;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace)
     OR EXISTS (SELECT 1 FROM public.workspaces WHERE id = v_workspace AND archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_root IS NULL OR v_reason IS NULL OR length(v_reason) > 500
     OR v_operation NOT IN ('post_transaction', 'transfer_accounts')
     OR jsonb_typeof(v_payload) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  SELECT t.* INTO v_current
  FROM public.transactions AS t
  WHERE t.workspace_id = v_workspace AND t.root_id = v_root AND t.status = 'active'
  ORDER BY t.version DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR v_current.type IN ('opening', 'reversal') THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;

  v_version := v_current.version + 1;
  INSERT INTO public.transactions(
    id, root_id, workspace_id, type, effective_date, amount, note,
    idempotency_key, created_by, version, status
  ) VALUES (
    v_reversal, v_root, v_workspace, 'reversal', v_current.effective_date,
    v_current.amount, v_reason, 'revise-reversal:' || v_reversal::text,
    auth.uid(), v_version, 'superseded'
  );
  INSERT INTO public.ledger_entries(transaction_id, line_no, workspace_id, account_id, amount_signed)
  SELECT v_reversal, le.line_no, le.workspace_id, le.account_id, -le.amount_signed
  FROM public.ledger_entries AS le WHERE le.transaction_id = v_current.id;
  UPDATE public.accounts AS a
  SET version = a.version + 1
  WHERE a.id IN (SELECT le.account_id FROM public.ledger_entries AS le WHERE le.transaction_id = v_current.id);
  UPDATE public.transactions SET status = 'superseded' WHERE id = v_current.id;

  IF v_operation = 'post_transaction' THEN
    v_request := v_payload || jsonb_build_object(
      'workspace_id', v_workspace, 'idempotency_key', v_key
    );
    SELECT p.transaction_id INTO v_new FROM public.post_transaction(v_request) AS p;
  ELSE
    v_request := v_payload || jsonb_build_object(
      'workspace_id', v_workspace, 'idempotency_key', v_key
    );
    SELECT t.transaction_id INTO v_new FROM public.transfer_accounts(v_request) AS t;
  END IF;
  UPDATE public.transactions
  SET root_id = v_root, version = v_version + 1, status = 'active'
  WHERE id = v_new;
  INSERT INTO public.audit_events(workspace_id, actor_id, action, entity_id, version)
  VALUES (v_workspace, auth.uid(), 'transaction.revised', v_root, v_version + 1);
  RETURN QUERY SELECT v_new, v_root, v_version + 1, v_reversal;
END; $$;

REVOKE ALL ON FUNCTION public.reverse_transaction(jsonb), public.revise_transaction(jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_transaction(jsonb), public.revise_transaction(jsonb)
  TO authenticated;

DROP FUNCTION IF EXISTS public.list_transactions(jsonb);
CREATE OR REPLACE FUNCTION public.list_transactions(p_request jsonb)
RETURNS TABLE(
  transaction_id uuid,
  type text,
  amount bigint,
  effective_date date,
  note text,
  account_ids uuid[],
  root_id uuid,
  version bigint,
  status text,
  splits jsonb
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.type, t.amount, t.effective_date, t.note,
    ARRAY(SELECT le.account_id FROM public.ledger_entries AS le
      WHERE le.transaction_id = t.id ORDER BY le.line_no),
    t.root_id, t.version, t.status,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'category_id', s.category_id, 'category_name', c.name,
      'budget_id', s.budget_id, 'amount', s.amount
    ) ORDER BY s.line_no)
      FROM public.transaction_splits AS s
      JOIN public.categories AS c ON c.id = s.category_id
      WHERE s.transaction_id = t.id), '[]'::jsonb)
  FROM public.transactions AS t
  WHERE t.workspace_id = (p_request->>'workspace_id')::uuid
    AND public.is_active_workspace_member(t.workspace_id)
  ORDER BY t.effective_date DESC, t.created_at DESC
  LIMIT 50;
$$;

DROP FUNCTION IF EXISTS public.get_transaction(jsonb);
CREATE OR REPLACE FUNCTION public.get_transaction(p_request jsonb)
RETURNS TABLE(
  transaction_id uuid,
  type text,
  amount bigint,
  effective_date date,
  note text,
  account_ids uuid[],
  root_id uuid,
  version bigint,
  status text,
  splits jsonb,
  created_at timestamptz
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.type, t.amount, t.effective_date, t.note,
    ARRAY(SELECT DISTINCT le.account_id FROM public.ledger_entries AS le
      WHERE le.transaction_id = t.id),
    t.root_id, t.version, t.status,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'category_id', s.category_id, 'category_name', c.name,
      'budget_id', s.budget_id, 'amount', s.amount
    ) ORDER BY s.line_no)
      FROM public.transaction_splits AS s
      JOIN public.categories AS c ON c.id = s.category_id
      WHERE s.transaction_id = t.id), '[]'::jsonb),
    t.created_at
  FROM public.transactions AS t
  WHERE t.id = COALESCE(
    nullif(p_request->>'transaction_id', '')::uuid,
    nullif(p_request->>'root_id', '')::uuid
  ) AND public.is_active_workspace_member(t.workspace_id);
$$;

REVOKE ALL ON FUNCTION public.list_transactions(jsonb), public.get_transaction(jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_transactions(jsonb), public.get_transaction(jsonb)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
