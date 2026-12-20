#!/usr/bin/env bash
set -euo pipefail

if [[ -n "${PGHOST:-}" ]]; then
  psql -v ON_ERROR_STOP=1 -f supabase/tests/0001_profiles_rls.sql
  exit 0
fi

PG_BIN_DIR="$(dirname "$(command -v postgres)")"
TMP_PG_DIR="$(mktemp -d /tmp/beruang_pg_test.XXXXXX)"
PGPORT="${PGPORT:-55432}"

cleanup() {
  if [[ -d "$TMP_PG_DIR/data" ]]; then
    "$PG_BIN_DIR/pg_ctl" -D "$TMP_PG_DIR/data" -m immediate stop >/dev/null 2>&1 || true
  fi
  rm -rf "$TMP_PG_DIR"
}
trap cleanup EXIT

"$PG_BIN_DIR/initdb" -D "$TMP_PG_DIR/data" -U postgres --auth=trust >/dev/null
if ! "$PG_BIN_DIR/pg_ctl" -D "$TMP_PG_DIR/data" -l "$TMP_PG_DIR/postgres.log" \
  -o "-p $PGPORT -k $TMP_PG_DIR" start >/dev/null; then
  cat "$TMP_PG_DIR/postgres.log" >&2
  exit 1
fi

"$PG_BIN_DIR/createdb" -h "$TMP_PG_DIR" -p "$PGPORT" -U postgres beruang_test
"$PG_BIN_DIR/psql" -h "$TMP_PG_DIR" -p "$PGPORT" -U postgres -d beruang_test \
  -v ON_ERROR_STOP=1 -f supabase/tests/0001_profiles_rls.sql
