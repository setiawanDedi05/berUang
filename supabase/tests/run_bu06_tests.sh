#!/usr/bin/env bash
set -euo pipefail

PG_BIN_DIR="$(dirname "$(command -v postgres)")"
TEST_PG_DIR="$(mktemp -d /tmp/beruang_bu06_test.XXXXXX)"
TEST_PG_PORT="${BU06_PGPORT:-55433}"

cleanup() {
  if [[ -d "$TEST_PG_DIR/data" ]]; then
    "$PG_BIN_DIR/pg_ctl" -D "$TEST_PG_DIR/data" -m immediate stop >/dev/null 2>&1 || true
  fi
  rm -rf "$TEST_PG_DIR"
}
trap cleanup EXIT

set +e
"$PG_BIN_DIR/initdb" -D "$TEST_PG_DIR/data" -U postgres --auth=trust --no-clean >/dev/null
INITDB_STATUS=$?
set -e
if [[ "$INITDB_STATUS" -ne 0 ]]; then
  printf '%s\n' 'shared_memory_type = mmap' 'dynamic_shared_memory_type = mmap' \
    >> "$TEST_PG_DIR/data/postgresql.conf"
fi
if ! "$PG_BIN_DIR/pg_ctl" -D "$TEST_PG_DIR/data" -l "$TEST_PG_DIR/postgres.log" \
  -o "-p $TEST_PG_PORT -k $TEST_PG_DIR -c shared_memory_type=mmap -c dynamic_shared_memory_type=mmap" start >/dev/null; then
  cat "$TEST_PG_DIR/postgres.log" >&2
  exit 1
fi
"$PG_BIN_DIR/createdb" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres beruang_bu06_test

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 <<'SQL'
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users (
  id uuid PRIMARY KEY,
  email text,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
SQL

for migration_file in supabase/migrations/*.sql; do
  "$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
    -v ON_ERROR_STOP=1 -f "$migration_file" >/dev/null
done

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -f supabase/tests/0002_bu06_transactions.sql >/dev/null

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -f supabase/tests/0003_bu07_transfers.sql >/dev/null

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -f supabase/tests/0005_bu09_reconciliation.sql >/dev/null

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -f supabase/tests/0006_bu10_periods.sql >/dev/null

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -f supabase/tests/0007_bu11_budgets.sql >/dev/null

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -f supabase/tests/0008_bu25_savings.sql >/dev/null

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -f supabase/tests/0009_bu26_reminders.sql >/dev/null

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -f supabase/tests/0010_bu27_inbox.sql >/dev/null

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -f supabase/tests/0011_bu28_receipts.sql >/dev/null

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -f supabase/tests/0012_bu28_voice_items.sql >/dev/null

"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 <<'SQL'
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);
SELECT * FROM public.post_transaction(jsonb_build_object(
  'workspace_id', '11111111-aaaa-4111-8111-111111111111',
  'account_id', '33333333-aaaa-4333-8333-333333333333',
  'type', 'opening', 'amount', '100', 'effective_date', '2026-12-20',
  'idempotency_key', 'bu06-race-opening', 'splits', '[]'::jsonb
));
SQL

set +e
"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -c "SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false); SELECT * FROM public.post_transaction(jsonb_build_object('workspace_id', '11111111-aaaa-4111-8111-111111111111', 'account_id', '33333333-aaaa-4333-8333-333333333333', 'type', 'expense', 'amount', '80', 'effective_date', '2026-12-20', 'idempotency_key', 'bu06-race-a', 'splits', jsonb_build_array(jsonb_build_object('category_id', '44444444-aaaa-4444-8444-444444444444', 'budget_id', NULL, 'amount', '80'))));" >"$TEST_PG_DIR/race-a.log" 2>&1 &
RACE_A_PID=$!
"$PG_BIN_DIR/psql" -h "$TEST_PG_DIR" -p "$TEST_PG_PORT" -U postgres -d beruang_bu06_test \
  -v ON_ERROR_STOP=1 -c "SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', false); SELECT * FROM public.post_transaction(jsonb_build_object('workspace_id', '11111111-aaaa-4111-8111-111111111111', 'account_id', '33333333-aaaa-4333-8333-333333333333', 'type', 'expense', 'amount', '80', 'effective_date', '2026-12-20', 'idempotency_key', 'bu06-race-b', 'splits', jsonb_build_array(jsonb_build_object('category_id', '44444444-aaaa-4444-8444-444444444444', 'budget_id', NULL, 'amount', '80'))));" >"$TEST_PG_DIR/race-b.log" 2>&1 &
RACE_B_PID=$!
wait "$RACE_A_PID"; RACE_A_STATUS=$?
wait "$RACE_B_PID"; RACE_B_STATUS=$?
set -e

if [[ "$RACE_A_STATUS" -eq 0 && "$RACE_B_STATUS" -eq 0 ]]; then
  cat "$TEST_PG_DIR/race-a.log" "$TEST_PG_DIR/race-b.log"
  echo "BU-06 concurrency test: both postings succeeded" >&2
  exit 1
fi
if [[ "$RACE_A_STATUS" -ne 0 && "$RACE_B_STATUS" -ne 0 ]]; then
  cat "$TEST_PG_DIR/race-a.log" "$TEST_PG_DIR/race-b.log"
  echo "BU-06 concurrency test: both postings failed" >&2
  exit 1
fi

echo "BU-06/BU-07/BU-09/BU-10/BU-11/BU-25/BU-26/BU-27/BU-28 database tests passed: retry, overflow, reconciliation, budget, savings, reminders, inbox, receipts, voice items and ACL."
