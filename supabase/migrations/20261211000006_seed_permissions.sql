-- =============================================================================
-- Migration 0006 — Katalog izin & template izin default per role
-- =============================================================================

insert into public.permissions (code, module, action, description) values
  ('dashboard.view',       'dashboard',   'view',           'Melihat dashboard'),
  -- Produk
  ('products.view',        'products',    'view',           'Melihat master barang'),
  ('products.create',      'products',    'create',         'Menambah produk'),
  ('products.update',      'products',    'update',         'Mengubah produk'),
  ('products.archive',     'products',    'archive',        'Mengarsipkan/mengaktifkan produk'),
  ('products.import',      'products',    'import',         'Import produk dari Excel'),
  ('products.export',      'products',    'export',         'Export produk ke Excel'),
  ('products.price_update','products',    'price_update',   'Mengubah harga jual & modal'),
  -- Master data lain
  ('master.view',          'master',      'view',           'Melihat kategori, merek, satuan, gudang'),
  ('master.manage',        'master',      'manage',         'Mengelola kategori, merek, satuan, gudang'),
  ('customers.view',       'customers',   'view',           'Melihat pelanggan'),
  ('customers.manage',     'customers',   'manage',         'Mengelola pelanggan'),
  ('suppliers.view',       'suppliers',   'view',           'Melihat supplier'),
  ('suppliers.manage',     'suppliers',   'manage',         'Mengelola supplier'),
  -- POS
  ('pos.use',              'pos',         'use',            'Membuka POS dan membuat transaksi'),
  ('pos.discount',         'pos',         'discount',       'Memberi diskon di POS'),
  ('pos.price_override',   'pos',         'price_override', 'Mengubah harga jual di POS'),
  ('pos.credit_sale',      'pos',         'credit_sale',    'Penjualan kredit / pembayaran sebagian'),
  ('pos.reprint',          'pos',         'reprint',        'Cetak ulang struk'),
  ('pos.return',           'pos',         'return',         'Retur penjualan dari POS'),
  ('pos.void',             'pos',         'void',           'Membatalkan transaksi POS'),
  ('pos.view_own',         'pos',         'view_own',       'Melihat transaksi milik sendiri'),
  ('pos.view_all',         'pos',         'view_all',       'Melihat semua transaksi POS'),
  -- Penjualan
  ('sales.view',           'sales',       'view',           'Melihat penjualan'),
  ('sales.create',         'sales',       'create',         'Membuat penjualan non-POS'),
  ('sales.cancel',         'sales',       'cancel',         'Membatalkan penjualan'),
  ('sales.return',         'sales',       'return',         'Retur penjualan'),
  -- Pembelian
  ('purchases.view',       'purchases',   'view',           'Melihat pembelian'),
  ('purchases.create',     'purchases',   'create',         'Membuat PO/faktur pembelian'),
  ('purchases.approve',    'purchases',   'approve',        'Menyetujui PO'),
  ('purchases.post',       'purchases',   'post',           'Memposting faktur pembelian'),
  ('purchases.cancel',     'purchases',   'cancel',         'Membatalkan pembelian'),
  ('purchases.return',     'purchases',   'return',         'Retur pembelian'),
  ('purchases.pay',        'purchases',   'pay',            'Pembayaran supplier'),
  -- Inventory
  ('inventory.view',       'inventory',   'view',           'Melihat stok'),
  ('inventory.view_cost',  'inventory',   'view_cost',      'Melihat HPP dan nilai persediaan'),
  ('inventory.receive',    'inventory',   'receive',        'Penerimaan barang'),
  ('inventory.adjust',     'inventory',   'adjust',         'Penyesuaian stok'),
  ('inventory.transfer',   'inventory',   'transfer',       'Transfer antar gudang'),
  ('inventory.stockcard',  'inventory',   'stockcard',      'Melihat kartu stok'),
  -- Stock opname
  ('stocktake.view',       'stocktake',   'view',           'Melihat stock opname'),
  ('stocktake.create',     'stocktake',   'create',         'Membuat sesi opname'),
  ('stocktake.count',      'stocktake',   'count',          'Input hitung fisik'),
  ('stocktake.approve',    'stocktake',   'approve',        'Menyetujui/menolak opname'),
  ('stocktake.post',       'stocktake',   'post',           'Memposting hasil opname'),
  -- Keuangan & akuntansi
  ('finance.view',         'finance',     'view',           'Melihat kas & bank'),
  ('finance.manage',       'finance',     'manage',         'Mencatat transaksi kas/bank'),
  ('finance.reconcile',    'finance',     'reconcile',      'Rekonsiliasi bank'),
  ('accounting.view',      'accounting',  'view',           'Melihat jurnal & buku besar'),
  ('accounting.journal',   'accounting',  'journal',        'Membuat jurnal umum'),
  ('accounting.reverse',   'accounting',  'reverse',        'Membuat jurnal pembalik'),
  ('accounting.close_period','accounting','close_period',   'Menutup periode akuntansi'),
  ('accounting.settings',  'accounting',  'settings',       'Mengatur akun & pemetaan'),
  -- Marketplace
  ('marketplace.view',     'marketplace', 'view',           'Melihat integrasi marketplace'),
  ('marketplace.connect',  'marketplace', 'connect',        'Menghubungkan/memutus toko'),
  ('marketplace.map',      'marketplace', 'map',            'Memetakan produk'),
  ('marketplace.sync',     'marketplace', 'sync',           'Menjalankan sinkronisasi manual'),
  ('marketplace.settings', 'marketplace', 'settings',       'Mengatur alokasi & kebijakan stok'),
  -- Laporan
  ('reports.view',         'reports',     'view',           'Melihat laporan operasional'),
  ('reports.export',       'reports',     'export',         'Export laporan'),
  ('reports.financial',    'reports',     'financial',      'Laporan keuangan (laba rugi, neraca, arus kas)'),
  ('reports.profit',       'reports',     'profit',         'Laporan keuntungan & HPP'),
  -- Sistem
  ('users.view',           'users',       'view',           'Melihat pengguna'),
  ('users.manage',         'users',       'manage',         'Mengelola pengguna'),
  ('roles.view',           'roles',       'view',           'Melihat role'),
  ('roles.manage',         'roles',       'manage',         'Mengelola role & izin'),
  ('settings.view',        'settings',    'view',           'Melihat pengaturan'),
  ('settings.manage',      'settings',    'manage',         'Mengubah pengaturan bisnis'),
  ('audit.view',           'audit',       'view',           'Melihat audit log')
on conflict (code) do nothing;

-- Template izin default per role sistem. Dipakai saat setup perusahaan.
create or replace function app.default_role_permission_codes(p_role text)
returns setof text
language sql
stable
set search_path = ''
as $$
  select pm.code
  from public.permissions pm
  where case p_role
    when 'OWNER' then true
    when 'ADMIN' then
      pm.code in (
        'dashboard.view',
        'master.view', 'master.manage',
        'customers.view', 'customers.manage', 'suppliers.view', 'suppliers.manage',
        'pos.use', 'pos.discount', 'pos.reprint', 'pos.return', 'pos.view_own', 'pos.view_all',
        'sales.view', 'sales.create', 'sales.return',
        'purchases.view', 'purchases.create', 'purchases.approve', 'purchases.post',
        'purchases.cancel', 'purchases.return', 'purchases.pay',
        'inventory.view', 'inventory.view_cost', 'inventory.receive', 'inventory.adjust',
        'inventory.transfer', 'inventory.stockcard',
        'stocktake.view', 'stocktake.create', 'stocktake.count',
        'finance.view',
        'marketplace.view', 'marketplace.map', 'marketplace.sync',
        'reports.view', 'reports.export',
        'settings.view'
      ) or pm.code like 'products.%'
    when 'KASIR' then
      pm.code in (
        'products.view', 'master.view', 'customers.view',
        'pos.use', 'pos.discount', 'pos.reprint', 'pos.view_own'
      )
    when 'GUDANG' then
      pm.code in (
        'products.view', 'master.view', 'suppliers.view', 'purchases.view',
        'inventory.view', 'inventory.receive', 'inventory.adjust',
        'inventory.transfer', 'inventory.stockcard',
        'stocktake.view', 'stocktake.create', 'stocktake.count'
      )
    else false
  end
$$;
