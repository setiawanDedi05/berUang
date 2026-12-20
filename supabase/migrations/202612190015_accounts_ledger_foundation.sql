-- BU-05: account and opening-balance ledger foundation.
CREATE TABLE IF NOT EXISTS public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120), type text NOT NULL CHECK (type IN ('cash','bank','e_wallet','credit')),
  owner_label text, credit_limit bigint, version bigint NOT NULL DEFAULT 1, archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(workspace_id,id)
);
CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('opening')), effective_date date NOT NULL, amount bigint NOT NULL CHECK (amount > 0),
  idempotency_key text NOT NULL, created_by uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id,idempotency_key)
);
CREATE TABLE IF NOT EXISTS public.ledger_entries (
  transaction_id uuid NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE, line_no integer NOT NULL,
  workspace_id uuid NOT NULL, account_id uuid NOT NULL REFERENCES public.accounts(id), amount_signed bigint NOT NULL,
  PRIMARY KEY(transaction_id,line_no)
);
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY; ALTER TABLE public.accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY; ALTER TABLE public.transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY; ALTER TABLE public.ledger_entries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.accounts, public.transactions, public.ledger_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.accounts, public.transactions, public.ledger_entries TO authenticated;
CREATE POLICY accounts_member_read ON public.accounts FOR SELECT TO authenticated USING (public.is_active_workspace_member(workspace_id));
CREATE POLICY transactions_member_read ON public.transactions FOR SELECT TO authenticated USING (public.is_active_workspace_member(workspace_id));
CREATE POLICY ledger_member_read ON public.ledger_entries FOR SELECT TO authenticated USING (public.is_active_workspace_member(workspace_id));

CREATE OR REPLACE FUNCTION public.list_accounts(p_request jsonb)
RETURNS TABLE(account_id uuid,name text,type text,owner_label text,balance bigint,credit_limit bigint,account_version bigint,archived_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT a.id,a.name,a.type,a.owner_label,coalesce(sum(le.amount_signed),0)::bigint,a.credit_limit,a.version,a.archived_at
 FROM accounts a LEFT JOIN ledger_entries le ON le.account_id=a.id
 WHERE a.workspace_id=(p_request->>'workspace_id')::uuid AND is_active_workspace_member(a.workspace_id)
 GROUP BY a.id;
$$;

CREATE OR REPLACE FUNCTION public.save_account(p_request jsonb)
RETURNS TABLE(account_id uuid,account_version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid := nullif(p_request->>'account_id','')::uuid; v_workspace uuid := (p_request->>'workspace_id')::uuid; v_name text:=btrim(p_request->>'name'); v_type text:=p_request->>'type'; v_version bigint;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id=v_workspace AND m.user_id=auth.uid() AND m.role='owner' AND m.status='active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 IF v_name IS NULL OR v_type NOT IN ('cash','bank','e_wallet','credit') THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
 IF v_id IS NULL THEN INSERT INTO accounts(id,workspace_id,name,type,owner_label,credit_limit) VALUES(gen_random_uuid(),v_workspace,v_name,v_type,p_request->>'owner_label',nullif(p_request->>'credit_limit','')::bigint) RETURNING id,version INTO v_id,v_version;
 ELSE UPDATE accounts SET name=v_name,type=v_type,owner_label=p_request->>'owner_label',credit_limit=nullif(p_request->>'credit_limit','')::bigint,version=version+1 WHERE id=v_id AND workspace_id=v_workspace AND archived_at IS NULL RETURNING version INTO v_version; END IF;
 IF v_version IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF; RETURN QUERY SELECT v_id,v_version;
END; $$;
REVOKE ALL ON FUNCTION public.list_accounts(jsonb),public.save_account(jsonb) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.list_accounts(jsonb),public.save_account(jsonb) TO authenticated;
