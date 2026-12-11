#!/usr/bin/env bash
# Backup logis database (schema public, app, auth) ke file .dump + checksum.
# Pemakaian: DATABASE_URL=postgresql://... ./scripts/backup.sh [direktori_tujuan]
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL (kata sandi jangan disimpan di repository)}"
OUT_DIR="${1:-./backups}"
mkdir -p "$OUT_DIR"

STAMP="$(TZ=Asia/Jakarta date +%Y%m%d_%H%M%S)"
FILE="$OUT_DIR/edison_${STAMP}.dump"

pg_dump "$DATABASE_URL" \
  --format=custom --compress=9 --no-owner --no-privileges \
  --schema=public --schema=app --schema=auth \
  --file="$FILE"

( cd "$OUT_DIR" && sha256sum "$(basename "$FILE")" > "$(basename "$FILE").sha256" )
pg_restore --list "$FILE" > /dev/null   # pastikan arsip terbaca

echo "Backup selesai: $FILE ($(du -h "$FILE" | cut -f1))"
