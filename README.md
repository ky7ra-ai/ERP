# EDISON BUSINESS MANAGEMENT

Sistem ERP & manajemen bisnis untuk **EDISON ELEKTRONIK** (toko elektronik & listrik, penjualan offline + Shopee + Tokopedia).

Stack: React + TypeScript + Tailwind · Supabase (PostgreSQL, Auth, Storage, Edge Functions) · GitHub.

## Status pembangunan

| Tahap | Isi | Status |
|---|---|---|
| 1 | Fondasi: arsitektur, ERD, migration, auth, role & izin, RLS, audit log | **Database selesai & teruji**; layout/dashboard UI menunggu persetujuan fondasi |
| 2 | Master data (produk, kategori, merek, satuan, supplier, customer, gudang, import/export) | Belum |
| 3 | POS | Belum |
| 4 | Pembelian & inventory (stock ledger, HPP moving average) | Belum |
| 5 | Stock opname | Belum |
| 6 | Keuangan & akuntansi | Belum |
| 7 | Marketplace Shopee & Tokopedia | Belum — butuh akses API resmi |
| 8 | Laporan & finalisasi | Belum |

## Dokumen desain

- [`docs/01-arsitektur.md`](docs/01-arsitektur.md) — arsitektur & keputusan teknis
- [`docs/02-erd.md`](docs/02-erd.md) — ERD per domain (Mermaid)
- [`docs/03-aturan-bisnis.md`](docs/03-aturan-bisnis.md) — stok, HPP, jurnal, opname, marketplace, **pertanyaan terbuka**
- [`docs/05-backup-pemulihan.md`](docs/05-backup-pemulihan.md) — backup & pemulihan

## Database

Migration ada di `supabase/migrations/` (sumber tunggal skema, berurutan):

| File | Isi |
|---|---|
| `…0001` | schema `app`, ekstensi, fungsi utilitas |
| `…0002` | companies, branches, profiles, roles, permissions, user_roles, override izin, penjaga integritas |
| `…0003` | app_settings, penomoran dokumen atomik, notifikasi, idempotency |
| `…0004` | audit_logs (append-only) + trigger audit |
| `…0005` | RLS & hak akses |
| `…0006` | katalog 69 izin + template per role |
| `…0007` | `setup_first_company()` dan `my_access()` |
| `…0008` | perbaikan dari advisor Supabase |
| `…0009` | master data: satuan, kategori, merek, gudang, supplier, pelanggan, produk, harga, riwayat harga |
| `…0010` | RPC: import produk (atomik), ubah harga, arsip produk |
| `…0011` | bucket Storage foto produk (privat) |
| `…0012` | perbaikan penjaga role sistem (cacat Tahap 1) |

### Menguji secara lokal (tanpa menyentuh Supabase)

```bash
./supabase/tests/run_local.sh      # butuh PostgreSQL + psql + pgbench
```

Menjalankan semua migration pada database sekali pakai, 163 pemeriksaan (RLS, role, anti-eskalasi, audit, penomoran, idempotency, isolasi perusahaan), dan uji konkurensi 20 koneksi paralel.

### Memulai di proyek Supabase sendiri

1. `supabase link --project-ref <ref>` lalu `supabase db push` (atau tempel tiap migration berurutan di SQL Editor).
2. Daftar akun pertama lewat Supabase Auth; panggil RPC `setup_first_company('EDISON ELEKTRONIK', 'Nama Anda')`. Akun itu menjadi OWNER.
3. **Jangan** menambahkan schema `app` ke "Exposed schemas" di pengaturan API.
4. Salin `.env.example` ke `.env`. Hanya URL & *publishable key* yang boleh ada di frontend. `service_role` / secret key **tidak boleh** masuk frontend maupun repository.

## Keamanan

- RLS aktif di semua tabel; izin dicek di database (`app.has_permission`), bukan hanya menu.
- Audit log append-only; role OWNER terakhir tidak dapat dicabut; anti-eskalasi hak.
- Secret tidak disimpan di repository (`.gitignore` menutup `.env*`).
