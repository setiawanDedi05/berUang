-- BU-10: make period coverage authoritative for every new ledger transaction.

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE public.periods
  DROP CONSTRAINT IF EXISTS periods_no_overlap;

ALTER TABLE public.periods
  ADD CONSTRAINT periods_no_overlap
  EXCLUDE USING gist (
    workspace_id WITH =,
    daterange(start_date, end_date, '[]') WITH &&
  );

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS period_id uuid;

UPDATE public.transactions AS t
SET period_id = p.id
FROM public.periods AS p
WHERE t.period_id IS NULL
  AND p.workspace_id = t.workspace_id
  AND t.effective_date BETWEEN p.start_date AND p.end_date;

ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_period_id_fkey;

ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_period_id_fkey
  FOREIGN KEY (period_id) REFERENCES public.periods(id);

CREATE OR REPLACE FUNCTION public.assign_transaction_period()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_period_id uuid;
BEGIN
  SELECT p.id
  INTO v_period_id
  FROM public.periods AS p
  WHERE p.workspace_id = NEW.workspace_id
    AND NEW.effective_date BETWEEN p.start_date AND p.end_date;

  IF v_period_id IS NULL THEN
    RAISE EXCEPTION 'PERIOD_NOT_FOUND';
  END IF;

  NEW.period_id := v_period_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS transactions_assign_period ON public.transactions;
CREATE TRIGGER transactions_assign_period
  BEFORE INSERT ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_transaction_period();

REVOKE ALL ON FUNCTION public.assign_transaction_period() FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
