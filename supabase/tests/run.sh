#!/usr/bin/env bash
# Applies every migration to a throwaway database and checks it. Needs psql and PGHOST/PGUSER/etc.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=rentmanager_test
psql -q -d postgres -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" -c "CREATE DATABASE $DB"
export PGOPTIONS='-c client_min_messages=warning'
run() { psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1" >/dev/null; }
for f in tests/00_supabase_stub schema business_logic integration_migration pro_upgrade multi_tenant_migration tests/01_legacy_data; do run "$f.sql"; done
run v2_upgrade.sql
run v2_upgrade.sql # must be safe to repeat
PGOPTIONS='-c client_min_messages=notice' psql -q -v ON_ERROR_STOP=1 -d "$DB" -f tests/02_v2_upgrade_test.sql 2>&1 | sed 's/^psql:[^ ]* NOTICE:  //'
run offline_sync.sql
run offline_sync.sql
PGOPTIONS='-c client_min_messages=notice' psql -q -v ON_ERROR_STOP=1 -d "$DB" -f tests/03_offline_sync_test.sql 2>&1 | sed 's/^psql:[^ ]* NOTICE:  //'
