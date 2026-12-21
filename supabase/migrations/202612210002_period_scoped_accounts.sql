-- Each period owns independent account instances and balances. Creating a
-- period copies the previous setup into fresh account rows with zero balances.

ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS period_id uuid;

CREATE TEMP TABLE account_period_map AS
SELECT a.id AS old_account_id, p.id AS period_id,
       gen_random_uuid() AS mapped_account_id,
       a.workspace_id, a.name, a.type, a.owner_label, a.credit_limit, a.version,
       a.archived_at, a.created_at
FROM public.accounts AS a
JOIN public.periods AS p ON p.workspace_id = a.workspace_id
WHERE a.period_id IS NULL;

INSERT INTO public.accounts(id, workspace_id, period_id, name, type, owner_label,
                            credit_limit, version, archived_at, created_at)
SELECT mapped_account_id, workspace_id, period_id, name, type, owner_label,
       credit_limit, version, archived_at, created_at
FROM account_period_map
;

UPDATE public.ledger_entries AS le
SET account_id = m.mapped_account_id
FROM public.transactions AS t
JOIN account_period_map AS m ON m.period_id = t.period_id
WHERE le.transaction_id = t.id
  AND le.account_id = m.old_account_id;

ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_period_id_fkey;
ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_period_scope_fkey
  FOREIGN KEY (workspace_id, period_id) REFERENCES public.periods(workspace_id, id);
CREATE INDEX IF NOT EXISTS accounts_workspace_period_idx
  ON public.accounts(workspace_id, period_id);

CREATE OR REPLACE FUNCTION public.enforce_ledger_account_period()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_period uuid;
  v_account_period uuid;
BEGIN
  SELECT t.period_id INTO v_period
  FROM public.transactions AS t
  WHERE t.id = NEW.transaction_id AND t.workspace_id = NEW.workspace_id;
  SELECT a.period_id INTO v_account_period
  FROM public.accounts AS a
  WHERE a.id = NEW.account_id AND a.workspace_id = NEW.workspace_id;
  IF v_period IS NULL OR v_account_period IS DISTINCT FROM v_period THEN
    RAISE EXCEPTION 'ACCOUNT_PERIOD_MISMATCH';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ledger_entries_account_period ON public.ledger_entries;
CREATE TRIGGER ledger_entries_account_period
BEFORE INSERT OR UPDATE OF account_id, transaction_id
ON public.ledger_entries FOR EACH ROW
EXECUTE FUNCTION public.enforce_ledger_account_period();

CREATE OR REPLACE FUNCTION public.list_accounts(p_request jsonb)
RETURNS TABLE(account_id uuid, name text, type text, owner_label text, balance bigint,
              credit_limit bigint, account_version bigint, archived_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT a.id, a.name, a.type, a.owner_label,
         coalesce(sum(le.amount_signed), 0)::bigint,
         a.credit_limit, a.version, a.archived_at
  FROM public.accounts AS a
  LEFT JOIN public.ledger_entries AS le ON le.account_id = a.id
  WHERE a.workspace_id = nullif(p_request->>'workspace_id', '')::uuid
    AND a.period_id = nullif(p_request->>'period_id', '')::uuid
    AND public.is_active_workspace_member(a.workspace_id)
  GROUP BY a.id;
$$;

CREATE OR REPLACE FUNCTION public.save_account(p_request jsonb)
RETURNS TABLE(account_id uuid, account_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid := nullif(p_request->>'account_id', '')::uuid;
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_period uuid := nullif(p_request->>'period_id', '')::uuid;
  v_name text := btrim(p_request->>'name');
  v_type text := p_request->>'type';
  v_version bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.memberships AS m
    JOIN public.workspaces AS w ON w.id = m.workspace_id
    JOIN public.periods AS p ON p.workspace_id = w.id AND p.id = v_period
    WHERE m.workspace_id = v_workspace AND m.user_id = auth.uid()
      AND m.role = 'owner' AND m.status = 'active' AND w.archived_at IS NULL
      AND p.status = 'open'
  ) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_name IS NULL OR v_name = '' OR v_type NOT IN ('cash', 'bank', 'e_wallet', 'credit') THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  IF v_id IS NULL THEN
    INSERT INTO public.accounts(workspace_id, period_id, name, type, owner_label, credit_limit)
    VALUES (v_workspace, v_period, v_name, v_type, nullif(p_request->>'owner_label', ''),
            nullif(p_request->>'credit_limit', '')::bigint)
    RETURNING id, version INTO v_id, v_version;
  ELSE
    UPDATE public.accounts AS a
    SET name = v_name, type = v_type,
        owner_label = nullif(p_request->>'owner_label', ''),
        credit_limit = nullif(p_request->>'credit_limit', '')::bigint,
        version = a.version + 1
    WHERE a.id = v_id AND a.workspace_id = v_workspace AND a.period_id = v_period
      AND a.archived_at IS NULL
    RETURNING a.version INTO v_version;
  END IF;
  IF v_version IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  RETURN QUERY SELECT v_id, v_version;
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_account(p_request jsonb)
RETURNS TABLE(account_id uuid, account_version bigint, archived_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_account uuid := nullif(p_request->>'account_id', '')::uuid;
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_archived timestamptz := now();
  v_version bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.memberships AS m
    JOIN public.workspaces AS w ON w.id = m.workspace_id
    JOIN public.accounts AS a ON a.workspace_id = w.id AND a.id = v_account
    JOIN public.periods AS p ON p.workspace_id = w.id AND p.id = a.period_id
    WHERE m.workspace_id = v_workspace AND m.user_id = auth.uid()
      AND m.role = 'owner' AND m.status = 'active' AND w.archived_at IS NULL
      AND p.status = 'open'
  ) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.accounts AS a
  SET archived_at = v_archived, version = a.version + 1
  WHERE a.id = v_account AND a.workspace_id = v_workspace AND a.archived_at IS NULL
  RETURNING a.version INTO v_version;
  IF v_version IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  RETURN QUERY SELECT v_account, v_version, v_archived;
END;
$$;

CREATE OR REPLACE FUNCTION public.define_period(p_request jsonb)
RETURNS TABLE(period_id uuid, period_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_start date := nullif(p_request->>'start_date', '')::date;
  v_end date := nullif(p_request->>'end_date', '')::date;
  v_id uuid;
  v_version bigint;
  v_source_period uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.memberships AS m
    JOIN public.workspaces AS w ON w.id = m.workspace_id
    WHERE m.workspace_id = v_workspace AND m.user_id = auth.uid()
      AND m.role = 'owner' AND m.status = 'active' AND w.archived_at IS NULL
  ) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_start IS NULL OR v_end IS NULL OR v_start > v_end THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.periods AS p WHERE p.workspace_id = v_workspace
      AND daterange(p.start_date, p.end_date, '[]') && daterange(v_start, v_end, '[]')
  ) THEN RAISE EXCEPTION 'PERIOD_OVERLAP'; END IF;
  PERFORM 1 FROM public.workspaces AS w WHERE w.id = v_workspace FOR UPDATE;
  INSERT INTO public.periods(workspace_id, start_date, end_date)
  VALUES (v_workspace, v_start, v_end)
  RETURNING id, version INTO v_id, v_version;

  SELECT p.id INTO v_source_period FROM public.periods AS p
  WHERE p.workspace_id = v_workspace AND p.id <> v_id AND p.end_date < v_start
  ORDER BY p.end_date DESC, p.id DESC LIMIT 1;
  IF v_source_period IS NOT NULL THEN
    INSERT INTO public.accounts(workspace_id, period_id, name, type, owner_label, credit_limit)
    SELECT a.workspace_id, v_id, a.name, a.type, a.owner_label, a.credit_limit
    FROM public.accounts AS a
    WHERE a.workspace_id = v_workspace AND a.period_id = v_source_period
      AND a.archived_at IS NULL;
  END IF;
  RETURN QUERY SELECT v_id, v_version;
EXCEPTION WHEN exclusion_violation OR unique_violation THEN
  RAISE EXCEPTION 'PERIOD_OVERLAP';
END;
$$;

CREATE OR REPLACE FUNCTION public.reconcile_account(p_request jsonb)
RETURNS TABLE(account_id uuid, account_version bigint,
              adjustment_transaction_id uuid, adjustment_amount bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_account uuid := nullif(p_request->>'account_id', '')::uuid;
  v_expected text := p_request->>'expected_version';
  v_observed_text text := p_request->>'observed_balance';
  v_observed numeric;
  v_current numeric;
  v_delta numeric;
  v_reason text := nullif(btrim(p_request->>'reason'), '');
  v_version bigint;
  v_tx uuid;
  v_key text := nullif(p_request->>'idempotency_key', '');
  v_today date;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace)
     OR EXISTS (SELECT 1 FROM public.workspaces WHERE id = v_workspace AND archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_account IS NULL OR v_key IS NULL OR v_observed_text IS NULL
     OR v_observed_text !~ '^-?[0-9]+$' OR v_reason IS NULL OR length(v_reason) > 500 THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  v_observed := v_observed_text::numeric;
  IF v_observed < -9223372036854775808 OR v_observed > 9223372036854775807 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;
  IF EXISTS (SELECT 1 FROM public.transactions AS t
             WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key) THEN
    SELECT t.id INTO v_tx FROM public.transactions AS t
    WHERE t.workspace_id = v_workspace AND t.idempotency_key = v_key;
    RETURN QUERY SELECT v_account,
      (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account AND a.workspace_id = v_workspace),
      v_tx, NULL::bigint;
    RETURN;
  END IF;

  SELECT (now() AT TIME ZONE coalesce(w.timezone, 'Asia/Jakarta'))::date, a.version
  INTO v_today, v_version
  FROM public.accounts AS a
  JOIN public.workspaces AS w ON w.id = a.workspace_id
  JOIN public.periods AS p ON p.id = a.period_id AND p.workspace_id = a.workspace_id
  WHERE a.id = v_account AND a.workspace_id = v_workspace
    AND a.archived_at IS NULL AND p.status = 'open'
    AND (now() AT TIME ZONE coalesce(w.timezone, 'Asia/Jakarta'))::date
        BETWEEN p.start_date AND p.end_date
  FOR UPDATE OF a;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF v_expected IS NOT NULL AND v_expected <> v_version::text THEN RAISE EXCEPTION 'STALE_VERSION'; END IF;

  SELECT coalesce(sum(le.amount_signed), 0) INTO v_current
  FROM public.ledger_entries AS le WHERE le.account_id = v_account;
  v_delta := v_observed - v_current;
  IF v_delta = 0 THEN
    RETURN QUERY SELECT v_account, v_version, NULL::uuid, 0::bigint;
    RETURN;
  END IF;

  v_tx := gen_random_uuid();
  INSERT INTO public.transactions(id, workspace_id, type, effective_date, amount, note,
                                  idempotency_key, created_by, root_id, version, status)
  VALUES (v_tx, v_workspace, 'adjustment', v_today, abs(v_delta)::bigint, v_reason,
          v_key, auth.uid(), v_tx, 1, 'active');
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
    (SELECT a.version FROM public.accounts AS a WHERE a.id = v_account AND a.workspace_id = v_workspace),
    v_tx, NULL::bigint;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_budget_overview(p_request jsonb)
RETURNS TABLE(period_id uuid, version bigint, eligible_cash bigint, savings bigint,
              unallocated bigint, available bigint, deficit bigint, budgets jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_period uuid := nullif(p_request->>'period_id', '')::uuid;
  v_period_version bigint;
  v_cash bigint;
  v_reserved bigint;
  v_deficit bigint;
  v_unallocated bigint;
BEGIN
  IF NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT p.version INTO v_period_version FROM public.periods AS p
  WHERE p.id = v_period AND p.workspace_id = v_workspace;
  IF v_period_version IS NULL THEN RAISE EXCEPTION 'INVALID_PERIOD'; END IF;
  SELECT coalesce(sum(greatest(x.balance, 0)), 0)::bigint INTO v_cash
  FROM (
    SELECT a.id, coalesce(sum(le.amount_signed), 0)::bigint AS balance
    FROM public.accounts AS a
    LEFT JOIN public.ledger_entries AS le ON le.account_id = a.id
    WHERE a.workspace_id = v_workspace AND a.period_id = v_period
      AND a.archived_at IS NULL AND a.type IN ('cash', 'bank', 'e_wallet')
    GROUP BY a.id
  ) AS x;
  SELECT coalesce(sum(greatest(x.balance, 0)), 0)::bigint,
         coalesce(sum(greatest(-x.balance, 0)), 0)::bigint
  INTO v_reserved, v_deficit
  FROM (
    SELECT b.id, coalesce(sum(be.amount_signed), 0)::bigint AS balance
    FROM public.budgets AS b LEFT JOIN public.budget_entries AS be
      ON be.budget_id = b.id AND be.period_id = v_period
    WHERE b.workspace_id = v_workspace GROUP BY b.id
  ) AS x;
  v_unallocated := v_cash - v_reserved;
  RETURN QUERY SELECT v_period, v_period_version, v_cash, 0::bigint, v_unallocated,
    greatest(v_unallocated, 0)::bigint, v_deficit,
    coalesce((
      SELECT jsonb_agg(items.item ORDER BY items.name, items.budget_id)
      FROM (
        SELECT b.id AS budget_id, b.name,
          jsonb_build_object('budget_id', b.id, 'name', b.name,
            'category_id', b.category_id, 'category_name', c.name,
            'rollover_rule', b.rollover_rule, 'opening', 0,
            'allocated', coalesce(sum(CASE WHEN be.kind IN ('allocation','transfer_in','transfer_out') THEN be.amount_signed ELSE 0 END),0),
            'spent', coalesce(sum(CASE WHEN be.kind = 'spend' THEN -be.amount_signed ELSE 0 END),0),
            'balance', coalesce(sum(be.amount_signed),0)) AS item
        FROM public.budgets AS b LEFT JOIN public.categories AS c ON c.id = b.category_id
        LEFT JOIN public.budget_entries AS be ON be.budget_id = b.id AND be.period_id = v_period
        WHERE b.workspace_id = v_workspace
        GROUP BY b.id, b.name, b.category_id, c.name, b.rollover_rule
      ) AS items
    ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.list_accounts(jsonb), public.save_account(jsonb), public.archive_account(jsonb), public.reconcile_account(jsonb),
  public.define_period(jsonb), public.get_budget_overview(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_accounts(jsonb), public.save_account(jsonb), public.archive_account(jsonb), public.reconcile_account(jsonb),
  public.define_period(jsonb), public.get_budget_overview(jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.enforce_ledger_account_period() FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
