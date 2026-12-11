#!/usr/bin/env bash
# Menjalankan seluruh migration + tes pada PostgreSQL LOKAL (database sekali pakai).
# Memakai shim Supabase (tests/00_supabase_shim.sql). Tidak menyentuh proyek Supabase.
#
# Contoh:  PSQL="psql -X -v ON_ERROR_STOP=1" PGBENCH=pgbench ./supabase/tests/run_local.sh
# Sandbox: PSQL="runuser -u postgres -- psql -X -v ON_ERROR_STOP=1" PGBENCH="runuser -u postgres -- pgbench" ...
set -euo pipefail

PSQL="${PSQL:-psql -X -v ON_ERROR_STOP=1}"
PGBENCH="${PGBENCH:-pgbench}"
DB="${DB:-edison_test}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

$PSQL -d postgres -c "drop database if exists $DB" -c "create database $DB"
trap '$PSQL -d postgres -c "drop database if exists $DB" >/dev/null' EXIT

$PSQL -d "$DB" -q < "$ROOT/tests/00_supabase_shim.sql"
for f in "$ROOT"/migrations/*.sql; do
  echo ">> migration $(basename "$f")"
  $PSQL -d "$DB" -q < "$f"
done

for TESTFILE in 10_foundation_test.sql 20_master_data_test.sql; do
  echo ">> tes: $TESTFILE"
  LOG="$(mktemp)"
  if ! $PSQL -d "$DB" -q < "$ROOT/tests/$TESTFILE" > "$LOG" 2>&1; then
    grep -E 'LULUS|GAGAL|ERROR|psql:' "$LOG" | tail -15
    echo "!!! TES GAGAL: $TESTFILE" >&2
    rm -f "$LOG"; exit 1
  fi
  grep -cE 'LULUS' "$LOG" | sed 's/^/   tes lulus: /'
  grep -E 'SEMUA' "$LOG"
  rm -f "$LOG"
done

echo ">> tes konkurensi penomoran dokumen (20 koneksi paralel x 100 nomor)"
$PSQL -d "$DB" -q -c "create table if not exists public.t_seen(num text primary key)" \
  -c "insert into public.companies (id, name) values ('dddddddd-0000-0000-0000-000000000001','Uji Konkurensi') on conflict do nothing"
TMP="$(mktemp)"; chmod 644 "$TMP"
echo "insert into public.t_seen select app.next_doc_number('dddddddd-0000-0000-0000-000000000001','sale', date '2026-12-11');" > "$TMP"
$PGBENCH -n -c 20 -j 4 -t 100 -f "$TMP" "$DB" | grep -E 'number of transactions|failed'
$PSQL -d "$DB" -qAt -c "select 'nomor unik: ' || count(*) || ', terakhir: ' || max(num) from public.t_seen"
rm -f "$TMP"
echo "=== SELESAI ==="
