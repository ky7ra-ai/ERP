# 03 — Aturan Bisnis & Alur Transaksi

Status: **USULAN — menunggu persetujuan.** Poin bertanda ⚠ adalah keputusan yang perlu dikonfirmasi pemilik/akuntan.

## 1. Prinsip umum

1. Dokumen transaksi: `draft` → `posted` → `cancelled`/`reversed`. Hanya `draft` yang boleh diubah.
2. Posting = satu transaksi database yang menulis: dokumen, `stock_movements`, `stock_balances`/`stock_valuations`, `payments`/`cash_transactions`, `journal_entries` + `journal_lines`, `audit_logs`.
3. Pembatalan dokumen `posted` = dokumen koreksi/pembalik (stok kembali, jurnal pembalik). Data asli tidak dihapus.
4. Tanggal transaksi di periode akuntansi yang sudah **ditutup** ditolak.
5. Setiap RPC posting menerima `idempotency_key`; permintaan ulang dengan key sama mengembalikan hasil yang sama, tanpa efek ganda.
6. Produk yang pernah bertransaksi hanya dapat **diarsipkan**.

## 2. Stok

- **Satuan:** ledger selalu dalam satuan dasar. `qty_base = qty × product_units.factor_to_base`. Contoh: 1 DUS = 24 PCS → faktor 24.
- **Rumus (sesuai brief):** `stok_tersedia = on_hand − reserved − buffer`.
- **Stok negatif:** ditolak. Pengaturan khusus `inventory.allow_negative_stock` (default `false`).
- **Kunci konkurensi:** fungsi posting mengunci baris `stock_balances` yang terlibat dengan `FOR UPDATE`, **diurutkan** `(warehouse_id, product_id)`.
- **Setiap perubahan stok = satu baris `stock_movements`** (append-only) dengan `balance_after` dan `unit_cost`. Tidak ada UPDATE langsung ke `stock_balances` dari klien.
- **Rekonsiliasi:** fungsi `app.verify_stock_integrity()` membandingkan `stock_balances.on_hand` dengan `SUM(qty_in − qty_out)` ledger; hasil selisih tampil di halaman pemeriksaan.

## 3. HPP — Moving Weighted Average (perpetual)

Notasi: `Q` = stok sebelum, `V` = nilai sebelum, `C = V/Q` = HPP rata-rata.

| Peristiwa | Rumus |
|---|---|
| **Penerimaan pembelian** qty `q`, biaya per unit `c` (sudah termasuk alokasi diskon & biaya tambahan) | `V' = V + q·c`, `Q' = Q + q`, `C' = V'/Q'` |
| **Penjualan** qty `q` | HPP unit = `C` (disimpan di `sale_items.cogs_unit`); `Q' = Q − q`, `V' = V − q·C`; `C` tidak berubah |
| **Retur penjualan** | masuk kembali di **HPP asli penjualan** (`sale_items.cogs_unit`); `C'` dihitung ulang seperti penerimaan |
| **Retur pembelian** | keluar di biaya penerimaan asal; `V' = V − q·c_asal`, `Q' = Q − q`, `C' = V'/Q'` (jika `Q'=0` → `C` terakhir dipertahankan) |
| **Penyesuaian +** | masuk di `C` saat ini (atau biaya yang diisi dengan izin khusus) |
| **Penyesuaian −** / **Opname −** | keluar di `C` |
| **Opname +** | masuk di `C` |
| **Transfer gudang** | keluar di `C` gudang asal; masuk gudang tujuan di biaya yang sama, `C'` tujuan dihitung ulang |
| **Stok nol / negatif** (bila diizinkan) | penjualan memakai `C` terakhir yang diketahui |

Pembulatan: biaya unit `numeric(18,4)`, nilai `numeric(18,2)`; selisih pembulatan ditaruh pada baris terakhir agar `V` tidak melenceng.

⚠ **Biaya tambahan pembelian** (ongkir, bongkar muat) dialokasikan **proporsional terhadap nilai barang** ke biaya unit.
⚠ **Diskon pembelian** mengurangi biaya unit (proporsional bila diskon level faktur).

## 4. Penjualan POS (RPC `pos_post_sale`)

Urutan dalam satu transaksi:
1. Cek `idempotency_key`; cek izin `pos.use`; cek periode terbuka.
2. Validasi item, harga (override butuh `pos.price_override`), diskon (butuh `pos.discount` bila > batas), pajak dari pengaturan.
3. Kunci `stock_balances`; tolak bila stok tersedia kurang (kecuali negatif diizinkan).
4. Hitung `grand_total`; validasi pembayaran: `Σ payments ≤ grand_total`; selisih = piutang (butuh izin `pos.credit_sale` dan batas kredit pelanggan).
5. Tulis `sales`, `sale_items` (+`cogs_unit`), `payments`, `stock_movements` (`sale_out`), update saldo & valuasi.
6. Kas/bank bertambah sesuai metode (lihat pemetaan akun), piutang bila ada.
7. Jurnal otomatis (tabel §8). Enqueue `sync_jobs` `push_stock` untuk produk terpengaruh (mengikuti kebijakan alokasi).
8. Nomor dokumen dari `app.next_doc_number`.

**Pembatalan** (izin `pos.void`, wajib alasan): jurnal pembalik, `stock_movements` pembalik (`sale_return` tipe void), pembayaran dibalik; dokumen jadi `cancelled`. **Retur** (izin `pos.return`): dokumen `sales_returns`, stok masuk di HPP asli, refund tunai/kredit-ke-piutang.

## 5. Pembelian

```
PO (draft→approved)  — tidak mengubah stok, tidak ada jurnal
   │
Penerimaan Barang (GR) draft → POSTED  — stok bertambah, HPP dihitung ulang
   │      jurnal:  Dr Persediaan / Cr Barang Diterima Belum Ditagih (GRNI)
   │
Faktur Pembelian (purchases)  — merujuk GR
          jurnal:  Dr GRNI (+ Dr PPN Masukan) / Cr Utang Usaha (kredit)  atau  Cr Kas/Bank (tunai)
Pembayaran Supplier  — Dr Utang Usaha / Cr Kas/Bank
```

- Stok hanya bertambah saat **GR diposting**.
- Pembelian kredit membentuk utang saat faktur diposting; `due_date` dari termin.
- **Selisih harga faktur vs GR (keputusan pemilik):** selisih diperlakukan sebagai **diskon/potongan harga dari toko**, sehingga nilai akhir pembelian = harga faktur yang dibayarkan. Saat faktur diposting, selisih per baris `(harga GR − harga faktur) × qty` menyesuaikan nilai: bagian untuk stok yang masih ada menyesuaikan nilai persediaan & HPP rata-rata; bagian untuk stok yang sudah terjual masuk ke HPP. Jurnal: `Dr Barang Diterima Belum Ditagih` (sebesar nilai GR) / `Cr Utang Usaha atau Kas` (sebesar faktur) / `Cr Persediaan` & `Cr HPP` (selisih). Bila harga faktur *lebih tinggi* dari GR, perlakuan sama dengan arah sebaliknya (koreksi biaya) dan akan ditampilkan untuk konfirmasi di layar faktur.
- Jalan pintas **Pembelian Langsung** (tunai di toko): satu aksi membuat GR + faktur + pembayaran dalam satu transaksi.
- Retur pembelian: stok keluar sesuai §3; jurnal Dr Utang/Kas / Cr Persediaan (+PPN).

## 6. Stock opname

1. **Buat sesi** (gudang, semua barang/kategori) → status `draft`. Sistem menyimpan `snapshot_at` dan `system_qty_snapshot` per barang.
2. **Penghitungan:** tiap barang yang dihitung menyimpan `counted_qty` dan `counted_at` (scan barcode atau input manual).
3. **Transaksi tetap berjalan** selama opname. Agar tidak salah:
   `expected_at_count = system_qty_snapshot + Σ(qty_in − qty_out) untuk movements dengan occurred_at ∈ (snapshot_at, counted_at]`
   `diff = counted_qty − expected_at_count`
4. **Ajukan → Setujui/Tolak** (`stocktake.approve`, tidak boleh orang yang sama dengan penghitung bila diatur).
5. **Posting:** selisih diterapkan sebagai **delta** (`stock_movements` tipe `opname`), bukan "set ke nilai", sehingga transaksi setelah waktu hitung tetap benar. Nilai selisih = `diff × C`.
6. Jurnal: selisih lebih `Dr Persediaan / Cr Selisih Persediaan`; selisih kurang `Dr Selisih Persediaan / Cr Persediaan`.
7. Opsi ⚠ *Bekukan gudang*: selama opname, transaksi keluar/masuk di gudang tersebut diblokir (cocok untuk toko kecil).

## 7. Keuangan, utang & piutang

- Kas dan bank adalah akun (`accounts`) yang ditautkan lewat `bank_accounts`.
- Penerimaan piutang: `Dr Kas/Bank / Cr Piutang Usaha`; pembayaran utang kebalikannya. Alokasi pembayaran ke faktur tertentu dicatat di tabel alokasi (Tahap 6).
- Saldo piutang/utang **diturunkan dari faktur terbuka + jurnal** (bukan angka manual) dan dicocokkan dengan akun kontrol di neraca saldo.
- Rekonsiliasi bank: tandai transaksi `reconciled` terhadap mutasi rekening; selisih ditampilkan.

## 8. Jurnal otomatis (pemetaan default — dapat diubah di `account_mappings`)

| Peristiwa | Debit | Kredit |
|---|---|---|
| Penjualan POS (lunas) | Kas / Bank (per metode); Diskon Penjualan | Penjualan Offline; PPN Keluaran |
| Penjualan kredit/sebagian | Piutang Usaha (sisa) + Kas/Bank (dibayar) | sama seperti di atas |
| HPP penjualan | HPP | Persediaan |
| Retur penjualan | Retur Penjualan; PPN Keluaran | Kas/Piutang |
| HPP retur | Persediaan | HPP |
| Penerimaan barang (GR) | Persediaan | Barang Diterima Belum Ditagih |
| Faktur pembelian | Barang Diterima Belum Ditagih; PPN Masukan | Utang Usaha / Kas |
| Pembayaran supplier | Utang Usaha | Kas/Bank |
| Penerimaan piutang | Kas/Bank | Piutang Usaha |
| Biaya operasional | Akun biaya | Kas/Bank |
| Pendapatan lain | Kas/Bank | Pendapatan Lain |
| Opname / penyesuaian (+) | Persediaan | Selisih Persediaan |
| Opname / penyesuaian (−) | Selisih Persediaan | Persediaan |
| Transfer antar rekening | Rekening tujuan | Rekening sumber |
| Penjualan marketplace diakui | Piutang Marketplace (dana belum cair) | Penjualan Shopee/Tokopedia |
| Biaya layanan marketplace | Biaya Layanan Marketplace | Piutang Marketplace |
| Pencairan dana (settlement) | Bank | Piutang Marketplace |

Akun default (kode usulan, perlu ditinjau akuntan): 1-1100 Kas, 1-1200 Bank, 1-1300 Piutang Usaha, 1-1400 Persediaan, 1-1500 PPN Masukan, 1-1600 Piutang Marketplace, 2-1100 Utang Usaha, 2-1150 Barang Diterima Belum Ditagih, 2-1200 PPN Keluaran, 3-1000 Modal, 3-2000 Laba Ditahan, 4-1000 Penjualan Offline, 4-1100 Penjualan Shopee, 4-1200 Penjualan Tokopedia, 4-2000 Diskon Penjualan, 4-3000 Retur Penjualan, 4-9000 Pendapatan Lain, 5-1000 HPP, 5-2000 Selisih Persediaan, 5-3000 Selisih Harga Pembelian, 6-xxxx Biaya (gaji, sewa, listrik, ongkir, layanan marketplace, dll).

**PPN:** EDISON ELEKTRONIK **Non-PKP** (keputusan pemilik) — pajak POS default 0%; akun PPN tersedia tetapi tidak dipakai.

**Penutupan buku:** menutup periode mengunci posting; penutupan tahun memindahkan laba/rugi tahun berjalan ke Laba Ditahan lewat jurnal penutup.

## 9. Marketplace

### 9.1 Kebijakan stok
- Rumus tersedia per kanal sama dengan §2. Tiga mode (`app_settings: marketplace.stock_policy`):
  1. **pooled** — satu stok gabungan; setiap listing diisi `stok_tersedia` yang sama (bukan stok tambahan).
  2. **split** — `channel_allocations(offline, shopee, tokopedia)`; **Σ alokasi ≤ stok_tersedia** (dijaga constraint trigger).
  3. **hybrid** — sebagian dialokasikan, sisanya pool bersama.
- **Saat stok dikurangi** (`marketplace.deduct_on`): `order_created` | `payment_verified` | `follow_marketplace_status`. Sebelum dikurangi, pesanan membuat **`inventory_reservations`** (mencegah overselling).
- Reservasi: dibuat saat pesanan masuk → dikonsumsi saat stok dikurangi → dilepas saat batal/gagal bayar.

### 9.2 Alur pesanan masuk (webhook)
1. Edge Function menerima webhook → **validasi tanda tangan/sumber** sesuai dokumentasi resmi platform.
2. Simpan ke `webhook_events` dengan `event_key` unik `(marketplace, shop, order_id, status, update_time)`; duplikat → diabaikan (idempoten).
3. Ambil detail pesanan via API resmi (jangan percaya payload saja), simpan `marketplace_orders/items`, petakan SKU lewat `marketplace_product_mappings` (bukan nama produk).
4. Reservasi/kurangi stok sesuai kebijakan; update stok pusat.
5. Enqueue `push_stock` ke kanal lain.
6. Catat `sync_logs`. Status sukses **hanya** bila API membalas sukses; error → `failed` + retry eksponensial (maks N kali) lalu muncul di Log Error.
7. **Cadangan:** pg_cron menarik pesanan/stok berkala untuk mengejar webhook yang hilang.

### 9.3 Siklus status
Status pesanan, pembayaran, pengiriman, dan settlement disimpan di kolom terpisah. Pemetaan status marketplace → status internal ditaruh di tabel konfigurasi yang diisi **dari dokumentasi resmi saat Tahap 7**, tidak ditebak sekarang.

### 9.4 Pengakuan penjualan (⚠ dapat dikonfigurasi)
`marketplace.recognize_sale_on`: `completed` (default, paling konservatif) | `shipped` | `paid`. Pesanan yang belum memenuhi status itu **tidak** masuk laporan penjualan final; stok tetap tercatat terpesan/keluar sesuai §9.1.

### 9.5 Settlement
Dana cair dicatat di `marketplace_settlements`; biaya layanan, ongkir, voucher dipisah. Selisih estimasi vs aktual muncul di laporan.

### 9.6 Mode simulasi
`marketplace_connections.mode = 'simulation'` ditandai label **SIMULASI** di setiap layar dan laporan; tidak pernah dihitung sebagai koneksi sungguhan dan data simulasi dipisah dari data produksi.

### 9.7 Status akses API (riset 11/12/2026)
- **Tokopedia:** portal developer mengumumkan penggabungan Seller API ke TikTok Shop Partner Center ([developer.tokopedia.com](https://developer.tokopedia.com)); konektor harus mengikuti dokumentasi TTSPC terbaru dan butuh pendaftaran aplikasi mitra.
- **Shopee:** Shopee Open Platform (akses mitra/aplikasi harus disetujui, otorisasi per toko). Detail endpoint, tanda tangan, dan batas laju **diverifikasi dari dokumentasi resmi saat Tahap 7**.
- Sebelum ada persetujuan akses, status koneksi = **Belum terhubung**.

## 10. Hak akses default

| Role | Ringkasan |
|---|---|
| OWNER | Semua izin, termasuk pengguna, role, pengaturan, persetujuan, penutupan buku, audit log. |
| ADMIN | Master barang, pembelian, penjualan, stok, laporan sesuai izin. Tidak: pengguna/role, pengaturan sistem, tutup buku, void tanpa izin khusus. |
| KASIR | POS, transaksi miliknya, cetak/cetak ulang struk, lihat produk (**tanpa harga modal**). |
| GUDANG | Penerimaan barang, stok, opname (hitung), kartu stok. Tidak menyetujui opname. |

Izin dapat diubah per role dan per pengguna; tidak ada pengguna yang dapat memberi izin yang tidak ia miliki.

## 11. Keputusan pemilik (11/12/2026)

| # | Pertanyaan | Keputusan | Dampak pada sistem |
|---|---|---|---|
| 1 | PKP? | **Non-PKP** | Tarif pajak default 0%. Akun PPN tetap ada di CoA tetapi tidak dipakai; pajak di POS tetap dapat diatur bila status berubah. |
| 2 | Cabang/gudang | **Satu cabang** | Satu cabang "Toko Pusat" dan satu gudang bawaan. Struktur multi-gudang tetap ada (transfer antar gudang dibangun di Tahap 4) tetapi tidak ditonjolkan di UI. |
| 3 | Selisih harga faktur vs penerimaan | **Dicatat sebagai diskon/potongan harga dari toko**; nilai akhir pembelian mengikuti harga yang dibayarkan | Lihat §5. |
| 4 | Pengakuan penjualan marketplace | **Saat pesanan selesai** | `marketplace.recognize_sale_on = completed` (sudah default). |
| 5 | Printer struk & barcode scanner | **Belum dipakai**; harus dapat dipasang kemudian | Lihat `docs/04-perangkat-pos.md`. |

Belum dijawab (tidak menghambat Tahap 2): kebijakan stok marketplace awal (usulan: *pooled*), serta ketersediaan akun developer Shopee/TikTok Shop (dibutuhkan Tahap 7).
