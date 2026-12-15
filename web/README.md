# EDISON Business Management — Frontend Web

React 19 + TypeScript (strict) + Vite + Tailwind CSS v4. Data dan autentikasi lewat Supabase
(Auth + PostgREST + Storage); seluruh hak akses ditegakkan oleh RLS/RPC di database, frontend hanya
menyembunyikan menu dan tombol sesuai `my_access()`.

Cakupan saat ini (Tahap 1–2 database): login, pendirian perusahaan pertama, dashboard, master data
(satuan, kategori, merek, gudang + lokasi rak, supplier, pelanggan), produk (daftar, form, harga per
kanal, harga modal, satuan alternatif, foto, arsip, impor/ekspor Excel, riwayat harga), serta
pengaturan (perusahaan, pengguna, role & izin, audit log), serta **Manajemen Stok** (lihat di bawah).

Navigasi: 4 tab bawah — **Kasir** (POS + Dashboard), **Stok** (Manajemen Produk & Manajemen Stok),
**Lainnya** (Pembelian, Keuangan, Akuntansi, Laporan; masih "Segera"), **Akun** (pengguna, info aplikasi, keluar).

## Menjalankan

```bash
cd web
cp .env.example .env     # lalu isi dua nilai publik di bawah
npm install
npm run dev              # http://localhost:5173
```

| Variabel | Isi |
|---|---|
| `VITE_SUPABASE_URL` | URL proyek, mis. `https://<ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key (`sb_publishable_…`) atau anon key lama |
| `VITE_ENABLE_SIGNUP` | `true` hanya saat membuat OWNER pertama; setelah itu `false` |

**Hanya nilai publik yang boleh ada di frontend.** Jangan pernah memasukkan `service_role`/secret key,
password database, atau token marketplace. `src/lib/env.ts` menolak kunci rahasia dan aplikasi tidak
akan tampil bila konfigurasi salah. `.env` sudah di-ignore git.

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev` | server pengembangan |
| `npm run build` | `tsc -b` lalu build produksi ke `dist/` |
| `npm run preview` | menjalankan hasil build secara lokal |
| `npm run typecheck` | pemeriksaan tipe saja |
| `npm run lint` | ESLint |
| `npm test` | Vitest (logika murni: parser, validasi form, skema Excel, dsb.) |

## Membuat OWNER pertama

1. Pastikan `VITE_ENABLE_SIGNUP=true`, buka aplikasi, lalu daftar lewat tab **Daftar**.
2. Setelah masuk, layar penyiapan meminta nama usaha dan nama Anda; ini memanggil RPC
   `setup_first_company` dan menjadikan akun tersebut OWNER.
3. **Matikan pendaftaran publik:** set `VITE_ENABLE_SIGNUP=false` lalu build ulang, dan di dasbor
   Supabase (Authentication → Sign In / Providers) nonaktifkan *Allow new users to sign up*.
   Pengaturan di Supabase-lah yang benar-benar menutup pendaftaran; variabel frontend hanya
   menyembunyikan tab.

Menghubungkan akun baru ke perusahaan yang sudah ada belum tersedia dari aplikasi (memerlukan Edge
Function di sisi server); halaman Pengguna hanya mengelola role/izin pengguna yang sudah terhubung.

## Memperbarui tipe database

`src/types/database.ts` dihasilkan dari skema Supabase — jangan diedit manual. Setelah ada migration
baru, hasilkan ulang (Supabase CLI: `supabase gen types typescript --project-id <ref>`, atau alat MCP
`generate_typescript_types`), tempel ke berkas itu, lalu jalankan `npm run typecheck` untuk melihat
kode yang terdampak.

## Struktur

```
src/
  auth/         sesi, my_access(), SessionGate, RequirePermission/Can
  components/   ui (Button, Form, Modal, Table, …), layout (AppLayout, nav)
  features/     hub (4 tab), dashboard, master, products, stock, settings — satu folder per modul
  lib/          env, supabase, format, parse, errors (pesan Indonesia), katalog izin
  pages/        login, penyiapan, 404
  types/        database.ts (dihasilkan)
```

Aturan yang dijaga di UI sesuai database: produk tidak dihapus tetapi diarsipkan (alasan wajib);
satuan dasar produk tidak dapat diubah; harga modal hanya tampil/ubah dengan izin
`inventory.view_cost`; impor Excel bersifat semua-atau-tidak-sama-sekali (maks. 5.000 baris) dan tidak
mengimpor stok awal; foto produk maks. 2 MB (JPEG/PNG/WebP) di bucket privat dengan URL bertanda tangan.

## Manajemen Stok

Stok hanya lahir dari **dokumen stok** (saldo awal, stok masuk, stok keluar, penyesuaian, opname). Semua
ditulis lewat RPC `post_stock_document` / `post_stocktake` yang memeriksa izin, mengunci saldo, dan menulis
**buku besar stok yang tidak dapat diubah** (`stock_ledger`). Klien hanya membaca tabel stok.

- **HPP** memakai rata-rata bergerak per produk per gudang; nilai persediaan = `total_value`. Biaya dipisah ke
  tabel `*_costs` sehingga hanya terbaca dengan izin `inventory.view_cost`.
- Stok **tidak boleh negatif**; koreksi lewat penyesuaian atau opname, bukan edit/hapus riwayat.
- Jumlah disimpan dalam **satuan dasar**; satuan alternatif dikonversi memakai faktor produk.
- Pengiriman dokumen memakai **idempotency key** sehingga coba ulang tidak menggandakan dokumen.
- **Opname**: sesi mencuplik produk aktif (opsional per kategori), hasil hitung disimpan bertahap, dan saat
  diposting selisih dihitung terhadap saldo *saat itu* (bukan cuplikan) agar transaksi selama menghitung tetap benar.
- Rute: `/stok/tersedia`, `/stok/masuk`, `/stok/keluar`, `/stok/penyesuaian`, `/stok/saldo-awal`,
  `/stok/riwayat`, `/stok/kartu/:produk`, `/stok/dokumen/:id`, `/stok/opname`, `/stok/opname/:id`.

## Pembelian Barang

Faktur pembelian **diposting langsung = barang diterima** (tanpa PO/draf/penerimaan sebagian). Semua penulisan
lewat RPC `post_purchase`, `record_purchase_payment`, `void_purchase_payment`, `post_purchase_return`; klien hanya
membaca tabel `purchases*`. Ringkasan utang per supplier lewat `supplier_payables()`.

- **Tunai** (lunas saat itu) atau **kredit** (jatuh tempo, default = termin supplier; uang muka opsional; cicilan
  lewat tombol *Bayar*). Pembayaran salah catat dibatalkan (*void*), bukan dihapus.
- Diskon faktur dan ongkir/biaya lain **dibagi ke tiap baris** sebanding nilainya (landed cost; sisa pembulatan ke
  baris terbesar) sehingga HPP stok mencerminkan biaya sebenarnya. Pratinjau di formulir memakai rumus yang sama.
- **Retur** terhadap faktur asli, pada nilai pembelian asli; hanya bila stok masih ada. Faktur tidak dapat diedit/dihapus.
- Sisa utang = total − retur − dibayar; bisa negatif (lebih bayar) bila faktur lunas lalu diretur.
- Nomor faktur supplier yang sama untuk supplier yang sama ditolak. Pengiriman memakai idempotency key.
- Belum ada: PO, pajak/PPN, pencatatan ke kas/bank (menyusul di modul Keuangan).
- Rute: `/pembelian`, `/pembelian/baru`, `/pembelian/utang`, `/pembelian/:id`, `/pembelian/:id/retur`.

## Membangun APK (Android)

Aplikasi dibungkus dengan [Capacitor](https://capacitorjs.com) (folder `android/`); isinya sama dengan
versi web dan tetap memakai Supabase lewat internet, jadi perangkat harus online.

Prasyarat: JDK 21, Android Studio (atau Android SDK dengan platform 36), Node 22+, dan `web/.env`
terisi (nilai publik dibaku ke dalam APK saat build — set `VITE_ENABLE_SIGNUP=false` untuk rilis).

```bash
cd web
npm install
npm run android:sync                      # build web + salin ke proyek Android
cd android && ./gradlew assembleDebug     # hasil: app/build/outputs/apk/debug/app-debug.apk
```

Atau `npm run android:open` untuk membuka Android Studio, lalu *Build > Build APK(s)*.
Alternatif tanpa SDK lokal: jalankan workflow **Android APK** di tab Actions GitHub (set variabel
repositori `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY`), lalu unduh artefaknya.

Catatan:
- APK debug hanya untuk uji. Untuk dibagikan/Play Store perlu keystore sendiri dan `assembleRelease`
  (atau `bundleRelease` untuk AAB); jangan simpan keystore atau passwordnya di repositori.
- ID aplikasi `id.edison.bm` ada di `capacitor.config.ts`; ubah sebelum rilis pertama bila perlu,
  karena tidak dapat diganti setelah terbit di Play Store.
- Capacitor 8 dipakai karena CLI versi 9 mensyaratkan Node 24.
- **Belum teruji di perangkat:** ekspor/unduh Excel memakai unduhan browser, yang tidak jalan di
  WebView Android; perlu plugin Filesystem + Share bila fitur itu dibutuhkan di APK.
