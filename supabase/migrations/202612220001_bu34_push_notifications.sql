-- BU-34: private device subscriptions and generic shared-workspace transaction pushes.

CREATE TABLE public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint_hash text NOT NULL UNIQUE CHECK (endpoint_hash ~ '^[0-9a-f]{32}$'),
  endpoint text,
  p256dh text,
  auth text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CHECK ((active AND user_id IS NOT NULL AND endpoint IS NOT NULL AND p256dh IS NOT NULL AND auth IS NOT NULL)
      OR (NOT active AND endpoint IS NULL AND p256dh IS NULL AND auth IS NULL))
);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.push_subscriptions FROM PUBLIC, anon, authenticated;
CREATE POLICY push_subscriptions_self_read ON public.push_subscriptions
  FOR SELECT TO authenticated USING (user_id = auth.uid() AND active);

CREATE OR REPLACE VIEW public.v_my_push_subscriptions WITH (security_invoker = false) AS
SELECT id FROM public.push_subscriptions WHERE user_id = auth.uid() AND active;
REVOKE ALL ON TABLE public.v_my_push_subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.v_my_push_subscriptions TO authenticated;

CREATE TABLE public.notification_preferences (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('partner_transaction')),
  enabled boolean NOT NULL DEFAULT false,
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, workspace_id, kind)
);
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notification_preferences FROM PUBLIC, anon, authenticated;

CREATE TABLE public.push_outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  transaction_id uuid NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind = 'partner_transaction'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'retry', 'delivered', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_error_code text,
  UNIQUE (transaction_id, kind)
);
CREATE INDEX push_outbox_ready_idx ON public.push_outbox_events(status, available_at, created_at);
ALTER TABLE public.push_outbox_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_outbox_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.push_outbox_events FROM PUBLIC, anon, authenticated;

CREATE TABLE public.push_deliveries (
  event_id uuid NOT NULL REFERENCES public.push_outbox_events(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES public.push_subscriptions(id) ON DELETE CASCADE,
  delivered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, subscription_id)
);
ALTER TABLE public.push_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_deliveries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.push_deliveries FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.register_my_push_subscription(p_request jsonb)
RETURNS TABLE(subscription_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_endpoint text := p_request->>'endpoint';
  v_p256dh text := p_request->'keys'->>'p256dh';
  v_auth text := p_request->'keys'->>'auth';
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  IF v_endpoint IS NULL OR length(v_endpoint) > 4096
     OR v_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[^[:space:]]+$'
     OR v_p256dh IS NULL OR v_p256dh !~ '^[A-Za-z0-9_-]{40,200}$'
     OR v_auth IS NULL OR v_auth !~ '^[A-Za-z0-9_-]{16,100}$' THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;

  INSERT INTO public.push_subscriptions(user_id, endpoint_hash, endpoint, p256dh, auth, active, revoked_at, updated_at)
  VALUES (auth.uid(), md5(v_endpoint), v_endpoint, v_p256dh, v_auth, true, NULL, now())
  ON CONFLICT (endpoint_hash) DO UPDATE
    SET user_id = EXCLUDED.user_id,
        endpoint = EXCLUDED.endpoint,
        p256dh = EXCLUDED.p256dh,
        auth = EXCLUDED.auth,
        active = true,
        revoked_at = NULL,
        updated_at = now()
    WHERE NOT public.push_subscriptions.active OR public.push_subscriptions.user_id = auth.uid()
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN RAISE EXCEPTION 'ENDPOINT_BOUND_TO_ANOTHER_USER'; END IF;
  RETURN QUERY SELECT v_id;
END; $$;

CREATE OR REPLACE FUNCTION public.revoke_my_push_subscription(p_request jsonb)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_endpoint text := p_request->>'endpoint';
  v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  IF v_endpoint IS NULL OR length(v_endpoint) > 4096 OR v_endpoint !~ '^https://[^[:space:]]+$' THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  UPDATE public.push_subscriptions
  SET active = false, user_id = NULL, endpoint = NULL, p256dh = NULL, auth = NULL,
      revoked_at = now(), updated_at = now()
  WHERE endpoint_hash = md5(v_endpoint) AND user_id = auth.uid() AND active;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count > 0 THEN RETURN true; END IF;
  RETURN NOT EXISTS (
    SELECT 1 FROM public.push_subscriptions s
    WHERE s.endpoint_hash = md5(v_endpoint) AND s.active AND s.user_id <> auth.uid()
  );
END; $$;

CREATE OR REPLACE FUNCTION public.get_my_push_subscription_id(p_request jsonb)
RETURNS TABLE(subscription_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id FROM public.push_subscriptions s
  WHERE auth.uid() IS NOT NULL AND s.user_id = auth.uid() AND s.active
    AND s.endpoint_hash = md5(p_request->>'endpoint');
$$;

CREATE OR REPLACE FUNCTION public.revoke_my_push_subscription_by_id(p_subscription_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED'; END IF;
  UPDATE public.push_subscriptions
  SET active = false, user_id = NULL, endpoint = NULL, p256dh = NULL, auth = NULL,
      revoked_at = now(), updated_at = now()
  WHERE id = p_subscription_id AND user_id = auth.uid() AND active;
  RETURN FOUND;
END; $$;

CREATE OR REPLACE FUNCTION public.get_notification_preferences(p_request jsonb)
RETURNS TABLE(kind text, enabled boolean, version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_workspace_member(v_workspace) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  RETURN QUERY SELECT 'partner_transaction'::text,
    COALESCE((SELECT p.enabled FROM public.notification_preferences p
      WHERE p.user_id = auth.uid() AND p.workspace_id = v_workspace AND p.kind = 'partner_transaction'), false),
    COALESCE((SELECT p.version FROM public.notification_preferences p
      WHERE p.user_id = auth.uid() AND p.workspace_id = v_workspace AND p.kind = 'partner_transaction'), 0::bigint);
END; $$;

CREATE OR REPLACE FUNCTION public.set_notification_preference(p_request jsonb)
RETURNS TABLE(kind text, enabled boolean, version bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_workspace uuid := nullif(p_request->>'workspace_id', '')::uuid;
  v_kind text := p_request->>'kind';
  v_enabled boolean := (p_request->>'enabled')::boolean;
  v_version bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_workspace_member(v_workspace)
     OR v_kind IS DISTINCT FROM 'partner_transaction' OR v_enabled IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = v_workspace AND w.type = 'shared' AND w.archived_at IS NULL) THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  INSERT INTO public.notification_preferences(user_id, workspace_id, kind, enabled)
  VALUES (auth.uid(), v_workspace, v_kind, v_enabled)
  ON CONFLICT (user_id, workspace_id, kind) DO UPDATE
    SET enabled = EXCLUDED.enabled, version = public.notification_preferences.version + 1, updated_at = now()
  RETURNING public.notification_preferences.version INTO v_version;
  RETURN QUERY SELECT v_kind, v_enabled, v_version;
END; $$;

CREATE OR REPLACE FUNCTION public.enqueue_partner_transaction_push()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'active' AND NEW.type IN ('income', 'expense', 'transfer')
     AND EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = NEW.workspace_id AND w.type = 'shared' AND w.archived_at IS NULL) THEN
    INSERT INTO public.push_outbox_events(workspace_id, transaction_id, actor_id, kind)
    VALUES (NEW.workspace_id, NEW.id, NEW.created_by, 'partner_transaction')
    ON CONFLICT (transaction_id, kind) DO NOTHING;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER transactions_enqueue_partner_push
AFTER INSERT ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.enqueue_partner_transaction_push();

CREATE OR REPLACE FUNCTION public.claim_push_outbox(p_limit integer DEFAULT 20)
RETURNS TABLE(event_id uuid, workspace_id uuid, transaction_id uuid, actor_id uuid, attempts integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  RETURN QUERY
  WITH ready AS (
    SELECT e.id FROM public.push_outbox_events e
    WHERE (e.status IN ('pending', 'retry') AND e.available_at <= now())
       OR (e.status = 'processing' AND e.lease_until < now())
    ORDER BY e.created_at, e.id
    FOR UPDATE SKIP LOCKED
    LIMIT greatest(1, least(COALESCE(p_limit, 20), 50))
  )
  UPDATE public.push_outbox_events e
  SET status = 'processing', attempts = e.attempts + 1, lease_until = now() + interval '5 minutes'
  FROM ready WHERE e.id = ready.id
  RETURNING e.id, e.workspace_id, e.transaction_id, e.actor_id, e.attempts;
END; $$;

CREATE OR REPLACE FUNCTION public.finish_push_outbox(p_event_id uuid, p_success boolean, p_error_code text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF p_success THEN
    UPDATE public.push_outbox_events SET status = 'delivered', lease_until = NULL, last_error_code = NULL
    WHERE id = p_event_id AND status = 'processing';
  ELSE
    UPDATE public.push_outbox_events
    SET status = CASE WHEN attempts >= 8 THEN 'failed' ELSE 'retry' END,
        available_at = now() + make_interval(secs => least(3600, (30 * power(2, least(attempts, 7)))::integer)),
        lease_until = NULL,
        last_error_code = CASE WHEN p_error_code ~ '^(HTTP_[0-9]{3}|SEND_FAILED|CONFIG_MISSING)$' THEN p_error_code ELSE 'SEND_FAILED' END
    WHERE id = p_event_id AND status = 'processing';
  END IF;
END; $$;

REVOKE ALL ON FUNCTION public.register_my_push_subscription(jsonb), public.revoke_my_push_subscription(jsonb),
  public.get_my_push_subscription_id(jsonb), public.revoke_my_push_subscription_by_id(uuid),
  public.get_notification_preferences(jsonb), public.set_notification_preference(jsonb),
  public.claim_push_outbox(integer), public.finish_push_outbox(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_my_push_subscription(jsonb), public.revoke_my_push_subscription(jsonb),
  public.get_my_push_subscription_id(jsonb), public.revoke_my_push_subscription_by_id(uuid),
  public.get_notification_preferences(jsonb), public.set_notification_preference(jsonb)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_push_outbox(integer), public.finish_push_outbox(uuid, boolean, text) TO service_role;
GRANT SELECT ON public.workspaces, public.memberships, public.transactions, public.notification_preferences, public.push_subscriptions, public.push_deliveries TO service_role;
GRANT UPDATE ON public.push_subscriptions TO service_role;
GRANT INSERT ON public.push_deliveries TO service_role;

NOTIFY pgrst, 'reload schema';
