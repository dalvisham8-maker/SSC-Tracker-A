#!/usr/bin/env bash
# Rebuilds a throw-away LOCAL Postgres database, applies every migration and runs the RLS tests.
# NEVER point this at your real Supabase project (it uses a shim that fakes auth.users).
#
# Usage (any local PostgreSQL 15+; set the usual PG* variables if needed):
#   PGHOST=localhost PGUSER=postgres ./supabase/tests/run_local_tests.sh
set -euo pipefail
cd "$(dirname "$0")/.."

DB="${TEST_DB:-ssc_rls_test}"
psql -q -d postgres -c "drop database if exists ${DB} with (force)" -c "create database ${DB}"
export PGDATABASE="$DB"

psql -q -v ON_ERROR_STOP=1 -f tests/00_local_supabase_shim.sql
for f in migrations/*.sql; do
  echo "applying $f"
  psql -q -v ON_ERROR_STOP=1 -f "$f" 2>&1 | grep -v "NOTICE" || true
done

set +e
psql -q -v ON_ERROR_STOP=1 -f tests/01_rls_tests.sql >/dev/null 2>&1
set -e

psql -At -F ' ' -c "select count(*) filter (where ok) || ' passed, ' || count(*) filter (where not ok) || ' failed, ' || count(*) || ' total' from t.results"
FAILED=$(psql -At -c "select count(*) from t.results where not ok")
if [ "$FAILED" != "0" ]; then
  psql -At -c "select 'FAIL ' || label || ' :: ' || coalesce(detail,'') from t.results where not ok"
  exit 1
fi
echo "ALL RLS TESTS PASSED"
