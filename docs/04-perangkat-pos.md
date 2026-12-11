# 04 — Perangkat POS: barcode scanner & printer struk

Status: belum ada perangkat (keputusan pemilik 11/12/2026). Sistem dirancang agar dapat dipasang kapan saja **tanpa mengubah database**.

## Barcode scanner
- Hampir semua scanner USB/Bluetooth bekerja sebagai *keyboard* (keyboard-wedge): mengetik kode lalu menekan Enter.
- Kolom pencarian POS & stock opname akan selalu fokus dan memproses input cepat yang diakhiri Enter sebagai pemindaian barcode. **Tidak perlu driver atau konfigurasi khusus.**
- Pencarian memeriksa `products.barcode` dan `product_units.barcode` (barcode per satuan, mis. barcode DUS berbeda dari PCS) → satuan terpilih otomatis.
- Sebelum scanner ada: kasir tetap bisa mencari lewat nama/SKU, dan kamera ponsel dapat dipakai sebagai pemindai (opsional, Tahap 3).

## Printer struk
- Lebar kertas diatur di `app_settings: pos.receipt_width_mm` (58 atau 80).
- **Tahap 3 (tanpa printer khusus):** struk dirender sebagai HTML dengan CSS `@page` 58/80 mm → dicetak lewat dialog cetak browser (bisa ke printer biasa, PDF, atau printer thermal yang terpasang sebagai printer sistem).
- **Nanti (printer thermal):** antarmuka `ReceiptPrinter` di frontend memiliki beberapa adapter yang dapat ditukar — (1) cetak browser, (2) ESC/POS via WebUSB/Web Serial/Bluetooth, (3) agen cetak lokal. Data struk (`sales`, `sale_items`, `payments`) sudah lengkap di database, jadi cetak ulang tidak bergantung perangkat.
- Template struk (nama toko, alamat, footer) disimpan di `app_settings` agar dapat diubah tanpa deploy.
