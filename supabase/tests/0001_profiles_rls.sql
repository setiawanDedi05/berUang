-- ACL-01 & ACL-02 tests for public.profiles and public.v_my_profile (BU-01)

\set ON_ERROR_STOP on

-- 1. Bootstrap minimal Supabase auth shim when running on plain PostgreSQL
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY,
  email text,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT USAGE ON SCHEMA auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;

-- 2. Apply BU-01 migration
\i supabase/migrations/202612190001_profiles_and_v_my_profile.sql

-- 3. Seed synthetic test identities A and B
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'usera@example.test', '{"display_name":"Pengguna A"}'::jsonb),
  ('22222222-2222-4222-8222-222222222222', 'userb@example.test', '{"full_name":"Pengguna B"}'::jsonb);

-- 4. Verify function/view hardening metadata
DO $$
DECLARE
  v_reloptions text[];
  v_proconfig text[];
  v_prosecdef boolean;
BEGIN
  SELECT reloptions INTO v_reloptions
  FROM pg_class
  WHERE oid = 'public.v_my_profile'::regclass;

  IF NOT ('security_invoker=true' = ANY(COALESCE(v_reloptions, ARRAY[]::text[]))) THEN
    RAISE EXCEPTION 'v_my_profile must have security_invoker=true';
  END IF;

  SELECT prosecdef, proconfig INTO v_prosecdef, v_proconfig
  FROM pg_proc
  WHERE oid = 'public.handle_new_user()'::regprocedure;

  IF NOT v_prosecdef THEN
    RAISE EXCEPTION 'handle_new_user must be SECURITY DEFINER';
  END IF;

  IF NOT (
    'search_path=""' = ANY(COALESCE(v_proconfig, ARRAY[]::text[]))
    OR 'search_path=' = ANY(COALESCE(v_proconfig, ARRAY[]::text[]))
  ) THEN
    RAISE EXCEPTION 'handle_new_user must fix empty search_path (got %)', v_proconfig;
  END IF;
END
$$;

-- 5. Positive control: A reads own profile via v_my_profile
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

DO $$
DECLARE
  v_count int;
  v_id uuid;
  v_name text;
BEGIN
  SELECT count(*) INTO v_count FROM public.v_my_profile;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected 1 profile row for A, got %', v_count;
  END IF;

  SELECT id, display_name INTO v_id, v_name FROM public.v_my_profile;
  IF v_id <> '11111111-1111-4111-8111-111111111111'::uuid OR v_name <> 'Pengguna A' THEN
    RAISE EXCEPTION 'Unexpected profile row for A: %, %', v_id, v_name;
  END IF;

  -- Negative control: A cannot read B via direct filter on v_my_profile or profiles
  SELECT count(*) INTO v_count
  FROM public.v_my_profile
  WHERE id = '22222222-2222-4222-8222-222222222222'::uuid;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'A must not see B via v_my_profile';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.profiles
  WHERE id = '22222222-2222-4222-8222-222222222222'::uuid;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'A must not see B via profiles';
  END IF;
END
$$;
COMMIT;

-- 6. Positive control: B reads own profile via v_my_profile
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);

DO $$
DECLARE
  v_id uuid;
  v_name text;
BEGIN
  SELECT id, display_name INTO v_id, v_name FROM public.v_my_profile;
  IF v_id <> '22222222-2222-4222-8222-222222222222'::uuid OR v_name <> 'Pengguna B' THEN
    RAISE EXCEPTION 'Unexpected profile row for B: %, %', v_id, v_name;
  END IF;
END
$$;
COMMIT;

-- 7. Negative controls: column restriction, direct DML denial, and anon denial (ACL-01, ACL-02)
DO $$
BEGIN
  -- Anon cannot select v_my_profile
  BEGIN
    SET LOCAL ROLE anon;
    PERFORM 1 FROM public.v_my_profile;
    RAISE EXCEPTION 'anon must be denied SELECT on v_my_profile';
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
  END;

  -- Anon cannot select profiles
  BEGIN
    SET LOCAL ROLE anon;
    PERFORM 1 FROM public.profiles;
    RAISE EXCEPTION 'anon must be denied SELECT on profiles';
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
  END;

  -- Authenticated cannot select non-allowlisted column created_at
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
    PERFORM created_at FROM public.profiles;
    RAISE EXCEPTION 'authenticated must be denied SELECT on profiles.created_at';
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
  END;

  -- Authenticated cannot INSERT/UPDATE/DELETE directly on profiles
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
    UPDATE public.profiles SET display_name = 'Hacked' WHERE id = '11111111-1111-4111-8111-111111111111'::uuid;
    RAISE EXCEPTION 'authenticated must be denied UPDATE on profiles';
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
  END;

  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
    DELETE FROM public.profiles WHERE id = '11111111-1111-4111-8111-111111111111'::uuid;
    RAISE EXCEPTION 'authenticated must be denied DELETE on profiles';
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
  END;

  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
    INSERT INTO public.profiles (id, display_name) VALUES ('33333333-3333-4333-8333-333333333333'::uuid, 'Fake');
    RAISE EXCEPTION 'authenticated must be denied INSERT on profiles';
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
  END;
END
$$;

SELECT 'ALL BU-01 RLS TESTS PASSED' AS result;
