# 05 — Backup & Pemulihan

## Lapisan perlindungan

1. **Backup Supabase** — harian otomatis; PITR (Point-in-Time Recovery) bila paket mendukung. Cek di Dashboard → Database → Backups.
2. **Backup mandiri** — `scripts/backup.sh` (pg_dump terkompresi + checksum). Jalankan terjadwal (cron / GitHub Actions) dan simpan di luar Supabase (mis. penyimpanan terpisah).
3. **Arsip laporan** — export bulanan laporan keuangan (PDF/Excel), tersedia pada Tahap 8.

## Backup

```bash
export DATABASE_URL='postgresql://postgres:<PASSWORD>@db.<ref>.supabase.co:5432/postgres'
./scripts/backup.sh ./backups
```

Menghasilkan `edison_YYYYMMDD_HHMMSS.dump` dan `.sha256`. Kata sandi database diambil dari Dashboard → Project Settings → Database. **Jangan** simpan di repository.

## Pemulihan

⚠ Selalu pulihkan ke database **kosong/baru** terlebih dahulu dan verifikasi, jangan langsung menimpa produksi.

```bash
export TARGET_DATABASE_URL='postgresql://…/postgres'
./scripts/restore.sh ./backups/edison_20261211_080000.dump
```

Skrip memverifikasi checksum, menolak target yang tidak kosong kecuali `FORCE=1`, lalu menampilkan jumlah baris tabel utama untuk dicocokkan.

## Uji pemulihan (wajib sebelum go-live)

1. Backup → pulihkan ke proyek Supabase cadangan.
2. Cocokkan jumlah baris, neraca saldo, dan `app.verify_stock_integrity()` (tersedia Tahap 4).
3. Catat tanggal & hasil uji di dokumen ini.

## Catatan

- Data di `auth.users` ikut dalam dump skema `auth`; restore penuh antar proyek Supabase sebaiknya mengikuti panduan resmi Supabase.
- File di Storage (foto produk) tidak ada dalam dump database; backup terpisah lewat Storage API.
