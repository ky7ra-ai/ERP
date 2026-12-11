# 02 — ERD (Entity Relationship Diagram)

Diagram dipecah per domain agar terbaca. Semua tabel bisnis memiliki `company_id`, `created_at`, `created_by`, dan (bila relevan) `updated_at`, `updated_by`. Kolom yang ditampilkan hanyalah kolom kunci; daftar lengkap ada di migration.

Legenda status dokumen: `draft` → `posted` → `cancelled` / `reversed`.

**Tahap 1 (sudah ada di migration):** bagian 1 (Organisasi & Pengguna) dan bagian 9 (Sistem). Bagian lain dirancang di sini dan dibangun pada tahap masing-masing.

## 1. Organisasi, pengguna, dan hak akses

```mermaid
erDiagram
  companies ||--o{ branches : punya
  companies ||--o{ profiles : "anggota"
  companies ||--o{ roles : punya
  profiles ||--o{ user_roles : "diberi"
  roles ||--o{ user_roles : "dipakai"
  roles ||--o{ role_permissions : berisi
  permissions ||--o{ role_permissions : "diberikan lewat"
  profiles ||--o{ user_permission_overrides : "pengecualian"
  permissions ||--o{ user_permission_overrides : ""
  companies { uuid id PK
    text name
    text npwp
    text timezone
    text currency }
  branches { uuid id PK
    uuid company_id FK
    text code
    text name }
  profiles { uuid id PK "= auth.users.id"
    uuid company_id FK
    text full_name
    bool is_active
    uuid default_branch_id FK }
  roles { uuid id PK
    uuid company_id FK
    text code "OWNER ADMIN KASIR GUDANG"
    bool is_system }
  permissions { uuid id PK
    text code "modul.aksi"
    text module }
```

## 2. Master data

```mermaid
erDiagram
  categories ||--o{ products : ""
  brands ||--o{ products : ""
  units ||--o{ products : "satuan dasar"
  products ||--o{ product_units : "satuan alternatif"
  units ||--o{ product_units : ""
  products ||--o{ product_prices : "harga jual per kanal"
  products ||--o{ product_price_history : ""
  suppliers ||--o{ products : "supplier utama"
  warehouses ||--o{ warehouse_locations : "rak/lokasi"
  products ||--o{ product_images : ""
  products { uuid id PK
    text sku UK
    text barcode UK
    text name
    uuid category_id FK
    uuid brand_id FK
    uuid base_unit_id FK
    numeric min_stock
    numeric max_stock
    uuid main_supplier_id FK
    text status "active|archived" }
  product_units { uuid id PK
    uuid product_id FK
    uuid unit_id FK
    numeric factor_to_base
    text barcode }
  product_prices { uuid id PK
    uuid product_id FK
    text channel "offline|shopee|tokopedia"
    numeric price }
  suppliers { uuid id PK
    text code UK
    text name
    text phone
    text email }
  customers { uuid id PK
    text code UK
    text name
    numeric credit_limit }
  warehouses { uuid id PK
    text code UK
    text name
    bool is_default }
```

Catatan: **harga modal tidak disimpan di `products`**; lihat `stock_valuations` (bagian 3) supaya kasir tidak dapat membacanya.

## 3. Persediaan (inventory)

```mermaid
erDiagram
  products ||--o{ stock_movements : ""
  warehouses ||--o{ stock_movements : ""
  products ||--o{ stock_balances : ""
  warehouses ||--o{ stock_balances : ""
  stock_balances ||--|| stock_valuations : "nilai & HPP"
  stock_balances ||--o{ inventory_reservations : "dipesan"
  stock_adjustments ||--o{ stock_adjustment_items : ""
  stock_transfers ||--o{ stock_transfer_items : ""
  stocktakes ||--o{ stocktake_items : ""
  channel_allocations }o--|| products : ""
  stock_movements { uuid id PK
    bigint seq "urutan global"
    uuid product_id FK
    uuid warehouse_id FK
    text movement_type "purchase_in|sale_out|sale_return|purchase_return|adjust|transfer_in|transfer_out|opname"
    numeric qty_in
    numeric qty_out
    numeric unit_cost
    numeric balance_after
    text ref_type
    uuid ref_id
    timestamptz occurred_at }
  stock_balances { uuid id PK
    uuid product_id FK
    uuid warehouse_id FK
    numeric on_hand
    numeric reserved
    numeric buffer
    numeric version }
  stock_valuations { uuid balance_id PK
    numeric avg_cost
    numeric total_value }
  inventory_reservations { uuid id PK
    uuid product_id FK
    uuid warehouse_id FK
    text channel
    numeric qty
    text status "active|released|consumed"
    text ref_type
    uuid ref_id }
  stocktakes { uuid id PK
    text doc_no UK
    uuid warehouse_id FK
    text status "draft|counting|submitted|approved|rejected|posted"
    timestamptz snapshot_at }
  stocktake_items { uuid id PK
    uuid stocktake_id FK
    uuid product_id FK
    numeric system_qty_snapshot
    numeric counted_qty
    timestamptz counted_at
    numeric diff_qty
    numeric diff_value }
```

## 4. Penjualan

```mermaid
erDiagram
  customers ||--o{ sales : ""
  sales ||--o{ sale_items : ""
  sales ||--o{ payments : "dibayar dengan"
  sales ||--o{ sales_returns : ""
  sales_returns ||--o{ sales_return_items : ""
  products ||--o{ sale_items : ""
  sales { uuid id PK
    text doc_no UK
    text channel "offline|shopee|tokopedia"
    uuid customer_id FK
    uuid cashier_id FK
    text status
    numeric subtotal
    numeric discount_total
    numeric tax_total
    numeric grand_total
    numeric paid_total
    text idempotency_key UK }
  sale_items { uuid id PK
    uuid sale_id FK
    uuid product_id FK
    uuid unit_id FK
    numeric qty
    numeric qty_base
    numeric unit_price
    numeric discount
    numeric cogs_unit "HPP saat posting" }
  payments { uuid id PK
    uuid sale_id FK
    text method "cash|transfer|qris|debit|credit"
    uuid bank_account_id FK
    numeric amount }
```

## 5. Pembelian

```mermaid
erDiagram
  suppliers ||--o{ purchase_orders : ""
  purchase_orders ||--o{ purchase_order_items : ""
  purchase_orders ||--o{ goods_receipts : ""
  goods_receipts ||--o{ goods_receipt_items : ""
  goods_receipts ||--o{ purchases : "difakturkan"
  purchases ||--o{ purchase_items : ""
  purchases ||--o{ supplier_payments : ""
  purchases ||--o{ purchase_returns : ""
  purchase_returns ||--o{ purchase_return_items : ""
  purchase_orders { uuid id PK
    text doc_no UK
    uuid supplier_id FK
    text status "draft|approved|partial|closed|cancelled" }
  goods_receipts { uuid id PK
    text doc_no UK
    uuid warehouse_id FK
    text status "draft|posted|cancelled" }
  purchases { uuid id PK
    text doc_no UK
    text payment_type "cash|credit"
    numeric extra_cost
    numeric grand_total
    numeric paid_total
    date due_date
    text status }
```

## 6. Keuangan & akuntansi

```mermaid
erDiagram
  accounts ||--o{ journal_lines : ""
  journal_entries ||--o{ journal_lines : ""
  accounting_periods ||--o{ journal_entries : ""
  accounts ||--o{ account_mappings : "dipakai oleh"
  accounts ||--o| bank_accounts : "akun kas/bank"
  bank_accounts ||--o{ cash_transactions : ""
  bank_accounts ||--o{ bank_reconciliations : ""
  accounts { uuid id PK
    text code UK
    text name
    text type "asset|liability|equity|revenue|expense"
    text normal_balance
    uuid parent_id FK }
  journal_entries { uuid id PK
    text doc_no UK
    date entry_date
    text source_type
    uuid source_id
    text status "posted|reversed"
    uuid reverses_id FK }
  journal_lines { uuid id PK
    uuid entry_id FK
    uuid account_id FK
    numeric debit
    numeric credit
    uuid customer_id
    uuid supplier_id }
  account_mappings { uuid id PK
    text key "sales_cash, inventory, cogs, ar, ap ..."
    uuid account_id FK }
  cash_transactions { uuid id PK
    text doc_no UK
    text kind "in|out|transfer|expense|other_income"
    uuid bank_account_id FK
    numeric amount }
```

Aturan database: `SUM(debit) = SUM(credit)` per jurnal (constraint trigger *deferred*); `journal_lines` hanya salah satu dari debit/credit > 0.

## 7. Marketplace

```mermaid
erDiagram
  marketplace_connections ||--o{ marketplace_product_mappings : ""
  marketplace_connections ||--o{ marketplace_orders : ""
  marketplace_orders ||--o{ marketplace_order_items : ""
  marketplace_orders ||--o{ marketplace_payments : ""
  marketplace_connections ||--o{ marketplace_settlements : ""
  marketplace_connections ||--o{ webhook_events : ""
  marketplace_connections ||--o{ sync_jobs : ""
  sync_jobs ||--o{ sync_logs : ""
  products ||--o{ marketplace_product_mappings : ""
  products ||--o{ channel_allocations : ""
  marketplace_connections { uuid id PK
    text marketplace "shopee|tokopedia"
    text shop_id
    text shop_name
    text mode "live|simulation"
    text status "connected|expired|error|disconnected" }
  marketplace_product_mappings { uuid id PK
    uuid product_id FK
    uuid connection_id FK
    text mp_product_id
    text mp_variant_id
    text mp_model_id
    text mp_sku
    text status }
  webhook_events { uuid id PK
    text event_key UK "idempotensi"
    jsonb payload
    text status "received|processed|failed|ignored" }
  sync_jobs { uuid id PK
    text job_type "push_stock|pull_orders|..."
    text status "queued|running|ok|failed"
    int attempts
    timestamptz next_run_at }
```

## 8. Dokumen sumber → jurnal

```
sales / sales_returns / purchases / goods_receipts / supplier_payments /
cash_transactions / stock_adjustments / stocktakes / marketplace_settlements
          └──► journal_entries (source_type, source_id)  — satu arah, otomatis
```

## 9. Sistem (Tahap 1)

```mermaid
erDiagram
  companies ||--o{ app_settings : ""
  companies ||--o{ document_sequence_configs : ""
  companies ||--o{ document_sequences : ""
  companies ||--o{ audit_logs : ""
  companies ||--o{ idempotency_keys : ""
  profiles ||--o{ notifications : ""
  app_settings { uuid id PK
    text key
    jsonb value }
  document_sequences { uuid id PK
    text doc_type
    text period_key
    bigint last_number }
  audit_logs { uuid id PK
    uuid actor_id
    text table_name
    uuid record_id
    text action
    jsonb old_data
    jsonb new_data
    text reason
    timestamptz created_at }
  idempotency_keys { uuid id PK
    text scope
    text key
    text request_hash
    jsonb response }
  notifications { uuid id PK
    uuid user_id FK
    text title
    bool is_read }
```

## 10. Tabel tambahan di luar daftar brief (usulan)

| Tabel | Alasan |
|---|---|
| `user_permission_overrides` | Izin per pengguna ("dapat diatur per modul dan tindakan"). |
| `stock_valuations` | Memisahkan HPP/nilai persediaan agar dapat dilindungi izin `inventory.view_cost`. |
| `product_prices`, `product_price_history` | Harga per kanal + riwayat perubahan harga. |
| `product_images`, `warehouse_locations` | Foto produk (Storage) dan rak/lokasi. |
| `account_mappings` | Pemetaan akun otomatis yang dapat dikonfigurasi akuntan. |
| `document_sequence_configs`, `idempotency_keys` | Penomoran dokumen & pencegahan transaksi ganda. |
| `bank_reconciliations` | Rekonsiliasi bank. |
| `stock_adjustment_items`, `stock_transfer_items`, `purchase_order_items` | Tabel detail yang diperlukan agar tidak ada JSON di kolom. |
