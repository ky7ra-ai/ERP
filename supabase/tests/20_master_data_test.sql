-- Tes master data (Tahap 2). Dijalankan SETELAH 10_foundation_test.sql pada database yang sama
-- (memakai pengguna, perusahaan, dan fungsi bantu schema t dari tes tersebut).
\set ON_ERROR_STOP on
\set owner   aaaaaaaa-0000-0000-0000-000000000001
\set admin   aaaaaaaa-0000-0000-0000-000000000002
\set kasir   aaaaaaaa-0000-0000-0000-000000000003
\set gudang  aaaaaaaa-0000-0000-0000-000000000004
\set bossb   bbbbbbbb-0000-0000-0000-000000000001
\set companyb bbbbbbbb-1111-0000-0000-000000000001

select id as company_id from public.companies where name = 'EDISON ELEKTRONIK' \gset

-- ------------------------------------------------------------------ Seed
select t.logout();
select t.ok(t.count(format($$select 1 from public.units where company_id = %L and code in ('PCS','BOX','DUS')$$, :'company_id')) = 3, 'seed: satuan PCS/BOX/DUS ada');
select t.ok(t.count(format($$select 1 from public.warehouses where company_id = %L and is_default$$, :'company_id')) = 1, 'seed: tepat satu gudang bawaan');
select t.ok(t.count(format($$select 1 from public.units where company_id = %L$$, :'companyb')) >= 3, 'seed: perusahaan lain juga mendapat satuan');
select t.fails(format($$insert into public.warehouses (company_id, code, name, is_default) values (%L, 'GD2', 'Gudang 2', true)$$, :'company_id'),
  'tidak boleh ada dua gudang bawaan');
select t.fails(format($$update public.warehouses set is_default = false where company_id = %L$$, :'company_id'),
  'gudang bawaan tidak bisa dicabut tanpa pengganti');
select id as wh_id from public.warehouses where company_id = :'company_id' and is_default \gset
select id as pcs_id from public.units where company_id = :'company_id' and code = 'PCS' \gset
select id as box_id from public.units where company_id = :'company_id' and code = 'BOX' \gset
select id as dus_id from public.units where company_id = :'company_id' and code = 'DUS' \gset

-- ------------------------------------------------------------------ Regresi: penjaga role sistem (migration 0012)
select t.login(:'owner');
select t.fails($$update public.roles set code = 'OWNER' where code = 'SUPERVISOR'$$, 'role kustom tidak bisa diganti kodenya menjadi OWNER');
select t.fails($$update public.roles set code = 'ADMIN' where code = 'SUPERVISOR'$$, 'kode bawaan lain (ADMIN) juga dicadangkan');
select t.fails($$update public.roles set is_system = true where code = 'SUPERVISOR'$$, 'role kustom tidak bisa ditandai sebagai role sistem');
update public.roles set name = 'Supervisor Toko' where code = 'SUPERVISOR';
select t.ok((select name = 'Supervisor Toko' from public.roles where code = 'SUPERVISOR'), 'role kustom tetap bisa diubah namanya');
select t.fails($$update public.roles set code = 'BOSS' where code = 'KASIR'$$, 'kode role sistem tidak bisa diubah');

-- ------------------------------------------------------------------ Kategori, merek
select t.login(:'admin');
insert into public.categories (company_id, name) values (:'company_id', 'Lampu') returning id as cat_id \gset
insert into public.categories (company_id, name, parent_id) values (:'company_id', 'LED', :'cat_id') returning id as cat2_id \gset
insert into public.brands (company_id, name) values (:'company_id', 'Philips') returning id as brand_id \gset
select t.fails(format($$insert into public.categories (company_id, name) values (%L, 'lampu')$$, :'company_id'),
  'nama kategori ganda (tak peka huruf besar) ditolak');
select t.ok(t.count(format($$select 1 from public.categories where company_id = %L and parent_id is not null$$, :'company_id')) = 1,
  'subkategori dapat dibuat');
select t.fails(format($$update public.categories set parent_id = %L where id = %L$$, :'cat2_id', :'cat_id'),
  'siklus hierarki kategori ditolak');
select t.fails(format($$update public.categories set parent_id = id where id = %L$$, :'cat_id'),
  'kategori tidak boleh menjadi induk dirinya');
select t.fails(format($$insert into public.brands (company_id, name) values (%L, 'PHILIPS')$$, :'company_id'),
  'nama merek ganda ditolak');

-- ------------------------------------------------------------------ Supplier & pelanggan
insert into public.suppliers (company_id, name, phone, payment_term_days) values (:'company_id', '  PT Terang Jaya  ', '0811', 30)
  returning id as sup_id \gset
select t.ok((select code = 'SUP/00001' and name = 'PT Terang Jaya' from public.suppliers where id = :'sup_id'),
  'supplier: kode otomatis SUP/00001, nama dirapikan');
insert into public.suppliers (company_id, name) values (:'company_id', 'CV Kabel Mas');
select t.ok(t.count($$select 1 from public.suppliers where code = 'SUP/00002'$$) = 1, 'supplier: kode berikutnya SUP/00002');
insert into public.customers (company_id, name, credit_limit) values (:'company_id', 'Budi', 500000) returning id as cus_id \gset
select t.ok((select code = 'CUS/00001' from public.customers where id = :'cus_id'), 'pelanggan: kode otomatis CUS/00001');
select t.fails(format($$update public.suppliers set code = 'X1' where id = %L$$, :'sup_id'), 'kode supplier tidak bisa diubah');
select t.fails(format($$insert into public.customers (company_id, name, email) values (%L, 'Salah', 'bukan-email')$$, :'company_id'),
  'email pelanggan tidak valid ditolak');
select t.fails(format($$insert into public.customers (company_id, name, credit_limit) values (%L, 'Minus', -1)$$, :'company_id'),
  'batas kredit negatif ditolak');
select t.fails(format($$insert into public.suppliers (company_id, code, name) values (%L, 'SUP/00001', 'Dobel')$$, :'company_id'),
  'kode supplier ganda ditolak');

-- ------------------------------------------------------------------ Produk
insert into public.products (company_id, sku, barcode, name, category_id, brand_id, base_unit_id, min_stock, max_stock,
                             main_supplier_id, default_warehouse_id)
values (:'company_id', 'lmp-led-9w', '8999999000011', '  Lampu LED 9W  ', :'cat2_id', :'brand_id', :'pcs_id', 10, 100, :'sup_id', :'wh_id')
returning id as prod_id \gset
select t.ok((select sku = 'LMP-LED-9W' and name = 'Lampu LED 9W' and status = 'active' from public.products where id = :'prod_id'),
  'produk: SKU jadi huruf besar, nama dirapikan, status aktif');
select t.fails(format($$insert into public.products (company_id, sku, name, base_unit_id) values (%L, 'Lmp-Led-9W', 'Dobel', %L)$$, :'company_id', :'pcs_id'),
  'SKU ganda (beda huruf besar/kecil) ditolak');
select t.fails(format($$insert into public.products (company_id, sku, barcode, name, base_unit_id) values (%L, 'X-1', '8999999000011', 'Barcode dobel', %L)$$, :'company_id', :'pcs_id'),
  'barcode ganda antar produk ditolak');
select t.fails(format($$insert into public.products (company_id, sku, name, base_unit_id, min_stock, max_stock) values (%L, 'X-2', 'Min>Max', %L, 10, 5)$$, :'company_id', :'pcs_id'),
  'stok maksimum < minimum ditolak');
select t.fails(format($$insert into public.products (company_id, sku, name, base_unit_id) values (%L, 'bad sku!', 'SKU aneh', %L)$$, :'company_id', :'pcs_id'),
  'format SKU tidak valid ditolak');
select t.fails(format($$insert into public.products (company_id, sku, name, base_unit_id, min_stock) values (%L, 'X-3', 'Min negatif', %L, -1)$$, :'company_id', :'pcs_id'),
  'stok minimum negatif ditolak');

-- Satuan alternatif
insert into public.product_units (company_id, product_id, unit_id, factor_to_base, barcode)
values (:'company_id', :'prod_id', :'box_id', 12, '8999999000012');
insert into public.product_units (company_id, product_id, unit_id, factor_to_base)
values (:'company_id', :'prod_id', :'dus_id', 144);
select t.ok(t.count(format($$select 1 from public.product_units where product_id = %L$$, :'prod_id')) = 2, 'satuan alternatif BOX & DUS tersimpan');
select t.fails(format($$insert into public.product_units (company_id, product_id, unit_id, factor_to_base) values (%L, %L, %L, 5)$$, :'company_id', :'prod_id', :'pcs_id'),
  'satuan alternatif = satuan dasar ditolak');
select t.fails(format($$insert into public.product_units (company_id, product_id, unit_id, factor_to_base) values (%L, %L, %L, 3)$$, :'company_id', :'prod_id', :'box_id'),
  'satuan alternatif ganda pada produk ditolak');
select t.fails(format($$update public.product_units set factor_to_base = 0 where product_id = %L$$, :'prod_id'), 'faktor konversi 0 ditolak');
select t.fails(format($$update public.product_units set barcode = '8999999000011' where unit_id = %L$$, :'dus_id'),
  'barcode satuan = barcode produk ditolak');
select t.fails(format($$update public.products set barcode = '8999999000012' where id = %L$$, :'prod_id'),
  'barcode produk = barcode satuan alternatif ditolak');
select t.fails(format($$update public.products set base_unit_id = %L where id = %L$$, :'box_id', :'prod_id'),
  'satuan dasar tidak dapat diubah');

-- Dua produk, barcode kosong boleh banyak
insert into public.products (company_id, sku, name, base_unit_id) values (:'company_id', 'KBL-NYA-2X15', 'Kabel NYA 2x1.5', :'pcs_id');
insert into public.products (company_id, sku, name, base_unit_id) values (:'company_id', 'KBL-NYA-2X25', 'Kabel NYA 2x2.5', :'pcs_id');
select t.ok(t.count($$select 1 from public.products where barcode is null$$) = 2, 'banyak produk tanpa barcode diperbolehkan');

-- Pencarian
select t.ok(t.count($$select 1 from public.products where name ilike '%led%'$$) = 1, 'pencarian nama (ilike) berfungsi');
select t.ok(t.count($$select 1 from public.products where barcode = '8999999000011'$$) = 1, 'pencarian barcode berfungsi');

-- ------------------------------------------------------------------ Harga & riwayat
select public.update_product_prices(:'prod_id', '{"offline":150000,"shopee":160000,"tokopedia":160000}'::jsonb, 100000, 'Harga awal');
select t.ok(t.count(format($$select 1 from public.product_prices where product_id = %L$$, :'prod_id')) = 3, 'harga 3 kanal tersimpan');
select t.ok(t.count(format($$select 1 from public.product_price_history where product_id = %L$$, :'prod_id')) = 4, 'riwayat harga: 3 kanal + modal tercatat');
select public.update_product_prices(:'prod_id', '{"offline":165000}'::jsonb, null, 'Naik harga supplier');
select t.ok((select old_price = 150000 and new_price = 165000 and reason = 'Naik harga supplier' and changed_by = :'admin'
             from public.product_price_history where product_id = :'prod_id' and price_type = 'offline'
             order by changed_at desc, id limit 1),
  'riwayat harga: nilai lama/baru, alasan, dan pelaku tercatat');
select public.update_product_prices(:'prod_id', '{"offline":165000}'::jsonb, null, 'sama saja');
select t.ok(t.count(format($$select 1 from public.product_price_history where product_id = %L and price_type = 'offline'$$, :'prod_id')) = 2,
  'riwayat harga: nilai sama tidak dicatat ulang');
select t.fails(format($$select public.update_product_prices(%L, '{"offline":-5}'::jsonb)$$, :'prod_id'), 'harga negatif ditolak');
select t.fails(format($$select public.update_product_prices(%L, '{"ebay":5}'::jsonb)$$, :'prod_id'), 'kanal harga tidak dikenal ditolak');

-- ------------------------------------------------------------------ KASIR
select t.login(:'kasir');
select t.ok(t.count('select 1 from public.products') = 3, 'KASIR dapat melihat produk');
select t.ok(t.count('select 1 from public.product_prices') = 3, 'KASIR dapat melihat harga jual');
select t.ok(t.count('select 1 from public.product_costs') = 0, 'KASIR TIDAK dapat melihat harga modal');
select t.ok(t.count($$select 1 from public.product_price_history where price_type = 'cost'$$) = 0, 'KASIR tidak melihat riwayat harga modal');
select t.ok(t.count($$select 1 from public.product_price_history where price_type = 'offline'$$) > 0, 'KASIR melihat riwayat harga jual');
select t.fails(format($$insert into public.products (company_id, sku, name, base_unit_id) values (%L, 'KSR-1', 'Dari kasir', %L)$$, :'company_id', :'pcs_id'),
  'KASIR tidak bisa menambah produk');
select t.fails(format($$select public.update_product_prices(%L, '{"offline":1}'::jsonb)$$, :'prod_id'), 'KASIR tidak bisa mengubah harga');
select t.fails(format($$select public.set_product_status(%L, 'archived', 'iseng')$$, :'prod_id'), 'KASIR tidak bisa mengarsipkan produk');
select t.ok(t.count('select 1 from public.suppliers') = 0, 'KASIR tidak melihat supplier');
select t.ok(t.count('select 1 from public.customers') = 1, 'KASIR dapat melihat pelanggan');
select t.fails($$select public.import_products('[{"sku":"A","name":"B"}]'::jsonb, true)$$, 'KASIR tidak bisa import');
select t.fails(format($$insert into public.customers (company_id, name) values (%L, 'Baru')$$, :'company_id'), 'KASIR tidak bisa menambah pelanggan');

-- ------------------------------------------------------------------ GUDANG
select t.login(:'gudang');
select t.ok(t.count('select 1 from public.products') = 3, 'GUDANG dapat melihat produk');
select t.ok(t.count('select 1 from public.product_costs') = 0, 'GUDANG tidak melihat harga modal');
with u as (update public.products set name = 'diubah gudang' returning 1)
select t.ok((select count(*) from u) = 0, 'GUDANG tidak bisa mengubah produk');

-- ------------------------------------------------------------------ Arsip
select t.login(:'admin');
select t.fails(format($$select public.set_product_status(%L, 'archived', '  ')$$, :'prod_id'), 'arsip tanpa alasan ditolak');
select public.set_product_status(:'prod_id', 'archived', 'Produk dihentikan supplier');
select t.ok((select status = 'archived' and archived_at is not null from public.products where id = :'prod_id'), 'produk berhasil diarsipkan');
select t.ok(t.count($$select 1 from public.audit_logs where table_name = 'products' and reason = 'Produk dihentikan supplier'$$) = 0,
  'ADMIN tanpa audit.view tidak melihat audit log');
select public.set_product_status(:'prod_id', 'active', 'Dijual lagi');
select t.ok((select status = 'active' and archived_at is null from public.products where id = :'prod_id'), 'produk aktif kembali');
select t.fails(format($$delete from public.products where id = %L$$, :'prod_id'), 'produk tidak dapat dihapus permanen');
select t.logout();
select t.ok(t.count($$select 1 from public.audit_logs where table_name = 'products' and reason = 'Produk dihentikan supplier' and action = 'UPDATE'$$) = 1,
  'audit: pengarsipan tercatat beserta alasan');
select t.ok((select actor_id = :'admin' and old_data ->> 'status' = 'active' and new_data ->> 'status' = 'archived'
             from public.audit_logs where table_name = 'products' and reason = 'Produk dihentikan supplier' limit 1),
  'audit: pelaku, data sebelum & sesudah benar');

-- ------------------------------------------------------------------ Import
select t.login(:'admin');
select count(*) as n_products_before from public.products \gset

-- 1) dry run dengan banyak kesalahan
select public.import_products($j$[
  {"sku":"IMP-1","name":"Saklar Tunggal","price_offline":"15000"},
  {"sku":"imp-1","name":"SKU dobel"},
  {"sku":"","name":"Tanpa SKU"},
  {"sku":"IMP-2","name":""},
  {"sku":"IMP-3","name":"Angka salah","price_offline":"abc"},
  {"sku":"IMP-4","name":"Barcode bentrok","barcode":"8999999000011"},
  {"sku":"LMP-LED-9W","name":"Ubah satuan","unit":"BOX"},
  {"sku":"IMP-5","name":"Min lebih besar","min_stock":"10","max_stock":"2"}
]$j$::jsonb, true) as res \gset
select t.ok((:'res'::jsonb -> 'errors') is not null and jsonb_array_length(:'res'::jsonb -> 'errors') = 7, 'import: 7 baris salah terdeteksi dengan nomor baris');
select t.ok((:'res'::jsonb ->> 'applied')::boolean = false, 'import: dry run tidak menyimpan');

-- 2) mode tulis dengan baris salah -> tidak ada yang tersimpan (atomik)
select public.import_products($j$[
  {"sku":"IMP-OK","name":"Baris benar"},
  {"sku":"IMP-BAD","name":""}
]$j$::jsonb, false) as res2 \gset
select t.ok((:'res2'::jsonb ->> 'applied')::boolean = false and (select count(*) from public.products) = :n_products_before,
  'import: satu baris salah -> tidak ada data tersimpan (atomik)');

-- 3) import benar
select public.import_products($j$[
  {"sku":"imp-10","name":"Saklar Tunggal","barcode":"8991111000010","category":"Saklar","brand":"Broco","unit":"pcs","min_stock":"5","cost_price":"9000","price_offline":"15000","price_shopee":"17000","price_tokopedia":"17000"},
  {"sku":"IMP-11","name":"Stop Kontak","category":"saklar","brand":"BROCO","unit":"PCS","price_offline":"20000"},
  {"sku":"IMP-12","name":"Fitting E27","unit":"SET"}
]$j$::jsonb, false) as res3 \gset
select t.ok((:'res3'::jsonb ->> 'applied')::boolean and (:'res3'::jsonb ->> 'inserted')::int = 3, 'import: 3 produk baru tersimpan');
select t.ok(t.count($$select 1 from public.categories where lower(name) = 'saklar'$$) = 1, 'import: kategori dibuat sekali (tak peka huruf besar)');
select t.ok(t.count($$select 1 from public.brands where lower(name) = 'broco'$$) = 1, 'import: merek dibuat sekali');
select t.ok((select u.code = 'PCS' from public.products p join public.units u on u.id = p.base_unit_id where p.sku = 'IMP-10'), 'import: satuan dinormalkan (pcs -> PCS)');
select t.ok((select p.default_warehouse_id = :'wh_id' from public.products p where p.sku = 'IMP-12'), 'import: gudang bawaan terisi');
select t.ok((select price = 15000 from public.product_prices pp join public.products p on p.id = pp.product_id where p.sku = 'IMP-10' and channel = 'offline'), 'import: harga jual tersimpan');
select t.ok((select cost_price = 9000 from public.product_costs c join public.products p on p.id = c.product_id where p.sku = 'IMP-10'), 'import: harga modal tersimpan');
select t.ok(t.count($$select 1 from public.product_price_history h join public.products p on p.id = h.product_id where p.sku = 'IMP-10' and h.reason = 'Import Excel'$$) = 4,
  'import: riwayat harga mencatat alasan "Import Excel"');

-- 4) import ulang = pembaruan, sel kosong tidak menghapus nilai lama
select public.import_products($j$[
  {"sku":"IMP-10","name":"Saklar Tunggal Putih","price_offline":"16000"}
]$j$::jsonb, false) as res4 \gset
select t.ok((:'res4'::jsonb ->> 'updated')::int = 1 and (:'res4'::jsonb ->> 'inserted')::int = 0, 'import ulang: dihitung sebagai pembaruan');
select t.ok((select name = 'Saklar Tunggal Putih' and barcode = '8991111000010' and category_id is not null and min_stock = 5
             from public.products where sku = 'IMP-10'), 'import ulang: sel kosong mempertahankan nilai lama');
select t.ok((select price = 16000 from public.product_prices pp join public.products p on p.id = pp.product_id where p.sku = 'IMP-10' and channel = 'offline'), 'import ulang: harga diperbarui');
select t.ok((select count(*) from public.products) = :n_products_before + 3, 'import ulang: tidak membuat produk ganda');

-- ------------------------------------------------------------------ Isolasi perusahaan
select t.logout();
insert into public.user_permission_overrides (company_id, user_id, permission_id, granted)
select :'companyb', :'bossb', id, true from public.permissions
where code in ('products.view', 'products.create', 'products.update', 'master.view', 'master.manage', 'suppliers.view', 'customers.view')
on conflict do nothing;

select t.login(:'bossb');
select t.ok(t.count('select 1 from public.products') = 0, 'perusahaan lain tidak melihat produk EDISON');
select t.ok(t.count('select 1 from public.suppliers') = 0, 'perusahaan lain tidak melihat supplier EDISON');
select t.ok(t.count('select 1 from public.customers') = 0, 'perusahaan lain tidak melihat pelanggan EDISON');
select t.ok(t.count('select 1 from public.units') >= 3 and t.count(format($$select 1 from public.units where company_id = %L$$, :'company_id')) = 0,
  'perusahaan lain hanya melihat satuan miliknya');
select t.fails(format($$insert into public.products (company_id, sku, name, base_unit_id) values (%L, 'HACK', 'Lintas perusahaan', %L)$$, :'company_id', :'pcs_id'),
  'tidak bisa membuat produk di perusahaan lain');
select t.fails(format($$select public.update_product_prices(%L, '{"offline":1}'::jsonb)$$, :'prod_id'), 'tidak bisa mengubah harga produk perusahaan lain');
select t.fails(format($$select public.set_product_status(%L, 'archived', 'serang')$$, :'prod_id'), 'tidak bisa mengarsipkan produk perusahaan lain');

-- FK komposit: produk perusahaan B tidak boleh memakai satuan/kategori perusahaan A (bahkan oleh superuser).
select t.logout();
select t.fails(format($$insert into public.products (company_id, sku, name, base_unit_id) values (%L, 'LINTAS', 'Lintas', %L)$$, :'companyb', :'pcs_id'),
  'FK komposit: produk perusahaan B tidak bisa memakai satuan perusahaan A');
select t.fails(format($$insert into public.product_prices (company_id, product_id, channel, price) values (%L, %L, 'offline', 1)$$, :'companyb', :'prod_id'),
  'FK komposit: harga perusahaan B tidak bisa menempel ke produk perusahaan A');

-- ------------------------------------------------------------------ Anon
set role anon;
select t.fails('select * from public.products', 'anon tidak bisa membaca produk');
select t.fails($$select public.import_products('[]'::jsonb)$$, 'anon tidak bisa memanggil import_products');
reset role;

\echo '=== SEMUA TES MASTER DATA LULUS ==='
