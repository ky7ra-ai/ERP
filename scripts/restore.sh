#!/usr/bin/env bash
# Pulihkan backup ke database TARGET. Menolak target yang sudah berisi tabel kecuali FORCE=1.
# Pemakaian: TARGET_DATABASE_URL=postgresql://... ./scripts/restore.sh backups/edison_xxx.dump
set -euo pipefail

: "${TARGET_DATABASE_URL:?Set TARGET_DATABASE_URL (database tujuan, sebaiknya baru/kosong)}"
FILE="${1:?Sebutkan file .dump}"

[ -f "$FILE" ] || { echo "File tidak ditemukan: $FILE" >&2; exit 1; }
if [ -f "$FILE.sha256" ]; then
  ( cd "$(dirname "$FILE")" && sha256sum -c "$(basename "$FILE").sha256" )
else
  echo "PERINGATAN: checksum tidak ada, integritas file tidak terverifikasi" >&2
fi

EXISTING="$(psql "$TARGET_DATABASE_URL" -Atc "select count(*) from pg_tables where schemaname = 'public'")"
if [ "$EXISTING" != "0" ] && [ "${FORCE:-0}" != "1" ]; then
  echo "Target sudah berisi $EXISTING tabel di schema public. Pakai database kosong, atau FORCE=1 bila yakin." >&2
  exit 1
fi

pg_restore --dbname="$TARGET_DATABASE_URL" --no-owner --no-privileges --exit-on-error "$FILE"

echo "Pemulihan selesai. Jumlah baris tabel utama (cocokkan dengan sumber):"
psql "$TARGET_DATABASE_URL" -c "
  select 'companies' t, count(*) from public.companies union all
  select 'profiles', count(*) from public.profiles union all
  select 'audit_logs', count(*) from public.audit_logs union all
  select 'user_roles', count(*) from public.user_roles"
