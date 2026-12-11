# 01 — Arsitektur EDISON BUSINESS MANAGEMENT

Status: **USULAN — menunggu persetujuan** sebelum Tahap 2 dimulai.

## 1. Gambaran umum

```
┌──────────────────────────── Klien (browser) ────────────────────────────┐
│ React + TypeScript + Tailwind  (desktop / tablet / smartphone, PWA)     │
│ - hanya memakai anon key + JWT pengguna                                 │
│ - tidak menyimpan secret apa pun                                        │
└───────────────┬───────────────────────────────┬─────────────────────────┘
                │ supabase-js (PostgREST, RLS)  │ supabase.rpc(...)
                ▼                               ▼
┌──────────────────────────── Supabase ───────────────────────────────────┐
│ Auth (JWT)      PostgREST        Storage (foto produk, lampiran)        │
│                                                                         │
│ PostgreSQL ── satu database utama ───────────────────────────────────── │
│   schema public : tabel bisnis (dilindungi RLS)                         │
│   schema app    : fungsi bantu & posting (tidak diekspos ke API)        │
│   RPC (public)  : pos_post_sale, post_goods_receipt, ... (atomik)       │
│                                                                         │
│ Edge Functions (Deno): webhook marketplace, OAuth callback, worker      │
│   antrean sinkronisasi, import/export berat. Memakai service_role       │
│   HANYA di sisi server.                                                 │
│ pg_cron: jadwal sinkronisasi berkala, pembersihan, backup logis         │
└───────────────┬─────────────────────────────────────────────────────────┘
                │ HTTPS (API resmi)
                ▼
        Shopee Open Platform        TikTok Shop Partner Center (Tokopedia)
```

## 2. Keputusan arsitektur utama

| # | Keputusan | Alasan |
|---|-----------|--------|
| A1 | **Logika transaksi hidup di PostgreSQL** (fungsi PL/pgSQL `SECURITY DEFINER`), bukan di frontend. | Satu transaksi database menjamin stok, HPP, kas, piutang, dan jurnal berubah bersama atau tidak sama sekali. Frontend tidak bisa melewati aturan. |
| A2 | **Stock ledger** (`stock_movements`) adalah sumber kebenaran; `stock_balances` hanya cache yang diperbarui oleh fungsi posting di transaksi yang sama. | Saldo selalu bisa dihitung ulang dan direkonsiliasi dari ledger. |
| A3 | **Ledger append-only.** Tidak ada UPDATE/DELETE pada `stock_movements`, `journal_lines`, `audit_logs`. Koreksi = baris pembalik. | Audit trail dan konsistensi laporan. |
| A4 | **Jurnal dibuat oleh fungsi posting**, bukan UI. Pemetaan akun dikonfigurasi di `account_mappings`. | Laporan keuangan otomatis konsisten dengan transaksi. |
| A5 | **RLS di semua tabel** + fungsi `app.has_permission(kode)`. Role hanyalah kumpulan permission; izin dicek di database. | Menyembunyikan menu di frontend tidak dianggap pengamanan. |
| A6 | **Data sensitif dipisah tabel** agar bisa dilindungi RLS: harga modal & nilai persediaan ada di tabel valuasi tersendiri (izin `inventory.view_cost`), bukan kolom di tabel yang dibaca kasir. | RLS tidak bisa menyembunyikan kolom. |
| A7 | **Multi-company siap, single-company dalam praktik.** Semua tabel punya `company_id`; FK komposit `(company_id, id)` mencegah relasi lintas perusahaan. | Biaya kecil sekarang, mencegah refactor besar kemudian. |
| A8 | **Idempotency**: setiap RPC posting menerima `idempotency_key`; webhook memakai unique key `(marketplace, store, event_id)`. | Cegah transaksi ganda (klik dua kali, jaringan putus, webhook duplikat). |
| A9 | **Kontrol konkurensi stok**: `SELECT … FOR UPDATE` pada baris `stock_balances` dengan urutan `(warehouse_id, product_id)` tetap. | Cegah stok negatif/ganda dan deadlock pada banyak kasir bersamaan. |
| A10 | **Kuantitas disimpan dalam satuan dasar** (`numeric(18,4)`); konversi satuan dilakukan saat input. | Satu satuan di ledger = tidak ada ambigu. |
| A11 | **Uang** memakai `numeric(18,2)` (Rupiah); tidak ada `float`. | Presisi akuntansi. |
| A12 | **Waktu** disimpan `timestamptz` (UTC); tampil Asia/Jakarta, format DD/MM/YYYY. Tanggal dokumen (`doc_date`) bertipe `date` Jakarta. | Konsisten lintas perangkat. |

## 3. Struktur repository

```
ERP/
├─ docs/                      dokumen desain (file ini, ERD, aturan bisnis)
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/             migration SQL berurutan (satu-satunya sumber skema)
│  ├─ functions/              Edge Functions (Tahap 7)
│  └─ tests/                  tes SQL (pgTAP-style, dijalankan lewat psql)
├─ scripts/                   backup/restore, utilitas
├─ web/                       aplikasi React + TypeScript (Tahap 1 bagian UI → seterusnya)
└─ .github/workflows/         CI: lint, type-check, tes SQL
```

## 4. Lapisan keamanan

1. **Authentication**: Supabase Auth (email + password; MFA opsional untuk OWNER).
2. **Authorization**: `roles` → `role_permissions` → `permissions`, ditambah `user_permission_overrides` per pengguna. Permission berbentuk `modul.aksi` (mis. `pos.void`).
3. **RLS**: kebijakan per tabel memeriksa `company_id = app.current_company_id()` dan `app.has_permission(...)`.
4. **Anti-eskalasi hak**: pengguna tidak dapat memberi role/permission yang ia sendiri tidak miliki; sistem menolak menghapus OWNER aktif terakhir.
5. **Audit log**: trigger generik mencatat siapa, kapan, data sebelum/sesudah, dan alasan (`set_config('app.change_reason', …)`). Tabel append-only.
6. **Secret**: kredensial marketplace (token OAuth, partner key) disimpan terenkripsi di sisi server (Supabase Vault / kolom terenkripsi), hanya dapat dibaca Edge Function `service_role`. Frontend tidak pernah menerimanya.
7. **Validasi**: CHECK constraint & FK di database (lapisan terakhir) + validasi skema (zod) di frontend dan Edge Function.

## 5. Konkurensi & konsistensi

- Semua RPC posting berjalan dalam **satu transaksi**; kegagalan = rollback penuh.
- Penomoran dokumen memakai `app.next_doc_number()` (atomic `INSERT … ON CONFLICT DO UPDATE`), aman untuk banyak kasir.
- Dokumen berstatus `draft → posted → cancelled/reversed`. Dokumen `posted` tidak dapat di-UPDATE oleh klien; trigger menolak. Pembatalan membuat dokumen/jurnal pembalik.
- Stok negatif ditolak kecuali pengaturan `inventory.allow_negative_stock = true` (default `false`).
- Penutupan periode akuntansi mengunci posting pada tanggal di periode tersebut.

## 6. Backup & pemulihan

- **Utama**: backup harian Supabase (dan PITR bila paket mendukung).
- **Cadangan mandiri**: `scripts/backup.sh` (`pg_dump` terkompresi + checksum) dan `scripts/restore.sh`; panduan di `docs/05-backup-pemulihan.md`. Uji pemulihan wajib dilakukan ke database kosong sebelum go-live.
- Export bulanan laporan keuangan (PDF/Excel) sebagai arsip tambahan.

## 7. Integrasi marketplace (ringkasan; detail di dokumen aturan bisnis)

- Semua panggilan keluar & masuk lewat **Edge Function**; frontend hanya membaca status.
- Alur: `webhook_events` (unik, idempoten) → `sync_jobs` (antrean, retry eksponensial) → `sync_logs`.
- Sinkronisasi berkala (pg_cron) sebagai cadangan webhook.
- Mode **SIMULASI** diberi label jelas dan tidak pernah tampil sebagai "terhubung".
- **Temuan riset (11/12/2026):** portal developer Tokopedia mengumumkan penggabungan Seller API ke **TikTok Shop Partner Center (TTSPC)**; sumber: [developer.tokopedia.com](https://developer.tokopedia.com). Artinya konektor "Tokopedia" kemungkinan besar harus memakai TTSPC/TikTok Shop Open API, bukan API Tokopedia lama. Untuk Shopee dipakai Shopee Open Platform v2 (OAuth per toko). Kedua dokumentasi resmi **wajib diverifikasi ulang dan persetujuan akses aplikasi diajukan** sebelum Tahap 7 — tidak ada endpoint yang akan ditebak.

## 8. Tahapan & definisi selesai

Sesuai brief (Tahap 1–8). Sebuah modul dianggap selesai bila: CRUD berfungsi, validasi ada, RLS + permission teruji, audit log tercatat, terhubung ke modul lain, responsif, dan tes SQL/UI lulus. Tidak ada tombol dekoratif.
