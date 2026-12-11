-- Tes fondasi Tahap 1: RLS, role, anti-eskalasi, audit, penomoran, idempotency, isolasi perusahaan.
-- Dijalankan oleh supabase/tests/run_local.sh pada database uji (bukan produksi).
\set ON_ERROR_STOP on
\set owner   aaaaaaaa-0000-0000-0000-000000000001
\set admin   aaaaaaaa-0000-0000-0000-000000000002
\set kasir   aaaaaaaa-0000-0000-0000-000000000003
\set gudang  aaaaaaaa-0000-0000-0000-000000000004
\set outsider aaaaaaaa-0000-0000-0000-000000000005
\set helper  aaaaaaaa-0000-0000-0000-000000000006
\set bossb   bbbbbbbb-0000-0000-0000-000000000001

create schema t;
grant usage on schema t to authenticated, anon;

create function t.login(p_uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', p_uid::text, false);
  perform set_config('role', 'authenticated', false);
end $$;

create function t.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', false);
end $$;

create function t.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'GAGAL: %', p_msg; end if;
  raise notice 'LULUS: %', p_msg;
end $$;

-- Berhasil bila SQL melempar error.
create function t.fails(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'LULUS: % (ditolak: %)', p_msg, sqlerrm;
    return;
  end;
  raise exception 'GAGAL: % — seharusnya ditolak', p_msg;
end $$;

create function t.count(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin execute 'select count(*) from (' || p_sql || ') x' into n; return n; end $$;

grant execute on all functions in schema t to authenticated, anon;

-- ------------------------------------------------------------------ Persiapan
insert into auth.users (id, email) values
  (:'owner', 'owner@edison.test'), (:'admin', 'admin@edison.test'),
  (:'kasir', 'kasir@edison.test'), (:'gudang', 'gudang@edison.test'),
  (:'outsider', 'outsider@edison.test'), (:'helper', 'helper@edison.test');

select t.ok((select count(*) from public.profiles) = 6, 'profil dibuat otomatis untuk tiap akun baru');

-- metadata signup tidak boleh menentukan perusahaan
insert into auth.users (id, email, raw_user_meta_data)
values ('cccccccc-0000-0000-0000-000000000001', 'evil@edison.test',
        jsonb_build_object('company_id', gen_random_uuid()::text, 'full_name', 'Penyusup'));
select t.ok((select company_id is null and full_name = 'Penyusup'
             from public.profiles where id = 'cccccccc-0000-0000-0000-000000000001'),
            'company_id dari metadata signup diabaikan');

-- ------------------------------------------------------------------ Anon
select t.logout();
set role anon;
select t.fails('select * from public.companies', 'anon tidak bisa membaca companies');
select t.fails('select public.my_access()', 'anon tidak bisa memanggil my_access');
reset role;

-- ------------------------------------------------------------------ Setup pertama
select t.login(:'outsider');
select t.ok(t.count('select 1 from public.companies') = 0, 'akun tanpa perusahaan tidak melihat perusahaan');
select t.ok(jsonb_array_length(public.my_access() -> 'permissions') = 0, 'akun tanpa perusahaan tidak punya izin');
select t.fails($$select public.setup_first_company('   ')$$, 'nama perusahaan kosong ditolak');

select t.login(:'owner');
select public.setup_first_company('EDISON ELEKTRONIK', 'Budi Owner') as company_id \gset
select t.ok(:'company_id' is not null, 'setup_first_company berhasil');
select t.ok(jsonb_array_length(public.my_access() -> 'permissions') = (select count(*) from public.permissions),
            'OWNER memiliki seluruh izin');
select t.ok((public.my_access() ->> 'company_name') = 'EDISON ELEKTRONIK', 'my_access memuat nama perusahaan');

select t.login(:'admin');
select t.fails($$select public.setup_first_company('Perusahaan Kedua')$$, 'setup kedua ditolak');

-- ------------------------------------------------------------------ Hubungkan pengguna (meniru Edge Function service_role)
select t.logout();
update public.profiles set company_id = :'company_id' where id in (:'admin', :'kasir', :'gudang', :'helper');
insert into public.user_roles (company_id, user_id, role_id)
select :'company_id', u.uid, r.id
from (values (:'admin'::uuid, 'ADMIN'), (:'kasir'::uuid, 'KASIR'), (:'gudang'::uuid, 'GUDANG')) u(uid, code)
join public.roles r on r.company_id = :'company_id' and r.code = u.code;

-- ------------------------------------------------------------------ Izin per role
select t.login(:'kasir');
select t.ok(app.has_permission('pos.use'), 'KASIR boleh memakai POS');
select t.ok(not app.has_permission('inventory.view_cost'), 'KASIR tidak boleh melihat HPP');
select t.ok(not app.has_permission('products.update'), 'KASIR tidak boleh mengubah produk');
select t.login(:'admin');
select t.ok(app.has_permission('products.update'), 'ADMIN boleh mengubah produk');
select t.ok(not app.has_permission('users.manage'), 'ADMIN tidak boleh mengelola pengguna');
select t.login(:'gudang');
select t.ok(app.has_permission('inventory.receive') and not app.has_permission('stocktake.approve'),
            'GUDANG boleh menerima barang, tidak boleh menyetujui opname');

-- ------------------------------------------------------------------ RLS sebagai KASIR
select t.login(:'kasir');
select t.ok(t.count('select 1 from public.audit_logs') = 0, 'KASIR tidak bisa membaca audit log');
select t.ok(t.count('select 1 from public.app_settings') > 0, 'KASIR bisa membaca pengaturan (mis. pajak)');
with u as (update public.app_settings set value = '99' where key = 'tax.default_rate' returning 1)
select t.ok((select count(*) from u) = 0, 'KASIR tidak bisa mengubah pengaturan');
select t.fails(format($$insert into public.user_roles (company_id, user_id, role_id)
  select %L, %L, id from public.roles where code = 'OWNER'$$, :'company_id', :'kasir'),
  'KASIR tidak bisa menjadikan diri sendiri OWNER');
select t.fails(format($$update public.profiles set is_active = false where id = %L$$, :'kasir'),
  'KASIR tidak bisa menonaktifkan diri sendiri');
select t.fails(format($$update public.profiles set company_id = null where id = %L$$, :'kasir'),
  'KASIR tidak bisa mengubah company_id');
update public.profiles set full_name = 'Kasir Satu' where id = :'kasir';
select t.ok((select full_name from public.profiles where id = :'kasir') = 'Kasir Satu', 'KASIR boleh mengubah nama sendiri');
select t.ok(t.count('select 1 from public.profiles') = 1, 'KASIR hanya melihat profil sendiri');

-- ------------------------------------------------------------------ Anti-eskalasi
select t.login(:'admin');
select t.fails(format($$insert into public.user_roles (company_id, user_id, role_id)
  select %L, %L, id from public.roles where code = 'OWNER'$$, :'company_id', :'admin'),
  'ADMIN tidak bisa menjadikan diri sendiri OWNER');

select t.login(:'owner');
insert into public.user_permission_overrides (company_id, user_id, permission_id, granted)
select :'company_id', :'admin', id, true from public.permissions where code = 'users.manage';

select t.login(:'admin');
select t.ok(app.has_permission('users.manage'), 'override per pengguna memberi izin');
select t.fails(format($$insert into public.user_roles (company_id, user_id, role_id)
  select %L, %L, id from public.roles where code = 'OWNER'$$, :'company_id', :'helper'),
  'pemegang users.manage tidak bisa memberi role di atas izinnya (OWNER)');
insert into public.user_roles (company_id, user_id, role_id)
select :'company_id', :'helper', id from public.roles where code = 'KASIR' and company_id = :'company_id';
select t.login(:'owner');
select t.ok(t.count(format($$select 1 from public.user_roles where user_id = %L$$, :'helper')) = 1,
            'role dalam batas izin sendiri boleh diberikan');
select t.login(:'admin');
select t.fails(format($$insert into public.role_permissions (role_id, permission_id)
  select r.id, p.id from public.roles r, public.permissions p
  where r.code = 'KASIR' and p.code = 'settings.manage'$$),
  'tanpa roles.manage tidak bisa mengubah izin role');

select t.login(:'owner');
delete from public.user_permission_overrides where user_id = :'admin';
select t.login(:'admin');
select t.ok(not app.has_permission('users.manage'), 'pencabutan override berlaku');

-- override penolakan
select t.login(:'owner');
insert into public.user_permission_overrides (company_id, user_id, permission_id, granted)
select :'company_id', :'kasir', id, false from public.permissions where code = 'pos.discount';
select t.login(:'kasir');
select t.ok(app.has_permission('pos.use') and not app.has_permission('pos.discount'),
            'override granted=false mencabut izin dari role');
select t.login(:'owner');
delete from public.user_permission_overrides where user_id = :'kasir';

-- ------------------------------------------------------------------ Penjaga OWNER & role sistem
select t.login(:'owner');
select t.fails(format($$delete from public.user_roles where user_id = %L$$, :'owner'),
  'OWNER aktif terakhir tidak bisa dicabut');
select t.fails(format($$update public.profiles set is_active = false where id = %L$$, :'owner'),
  'OWNER tidak bisa menonaktifkan diri sendiri');
with d as (delete from public.roles where code = 'KASIR' returning 1)
select t.ok((select count(*) from d) = 0, 'role sistem tidak bisa dihapus lewat API (RLS)');
select t.logout();
select t.fails($$delete from public.roles where code = 'KASIR'$$, 'role sistem tidak bisa dihapus bahkan oleh superuser (trigger)');
select t.login(:'owner');
select t.fails($$delete from public.role_permissions where role_id = (select id from public.roles where code = 'OWNER')$$,
  'izin role OWNER tidak bisa dicabut');
select t.fails(format($$insert into public.roles (company_id, code, name, is_system) values (%L, 'OWNER', 'Palsu', false)$$, :'company_id'),
  'role OWNER kedua tidak bisa dibuat');

insert into public.roles (company_id, code, name) values (:'company_id', 'SUPERVISOR', 'Supervisor');
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
where r.code = 'SUPERVISOR' and p.code in ('pos.use', 'pos.void', 'reports.view');
select t.ok(t.count($$select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id where r.code = 'SUPERVISOR'$$) = 3,
            'OWNER dapat membuat role kustom dengan izin');

-- dua OWNER: pencabutan salah satu boleh, yang terakhir tidak
insert into public.user_roles (company_id, user_id, role_id)
select :'company_id', :'admin', id from public.roles where code = 'OWNER';
delete from public.user_roles where user_id = :'owner'
  and role_id = (select id from public.roles where code = 'OWNER');
select t.ok(t.count(format($$select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id
  where r.code = 'OWNER' and ur.user_id = %L$$, :'owner')) = 0, 'OWNER boleh dicabut jika masih ada OWNER lain');
select t.login(:'admin');
select t.fails(format($$delete from public.user_roles where user_id = %L and role_id = (select id from public.roles where code = 'OWNER')$$, :'admin'),
  'OWNER terakhir (admin) tidak bisa dicabut');
insert into public.user_roles (company_id, user_id, role_id)
select :'company_id', :'owner', id from public.roles where code = 'OWNER';
delete from public.user_roles where user_id = :'admin'
  and role_id = (select id from public.roles where code = 'OWNER');
select t.login(:'owner');
select t.ok(app.has_permission('audit.view'), 'OWNER kembali menjadi satu-satunya OWNER');

-- ------------------------------------------------------------------ Audit log
begin;
select set_config('app.change_reason', 'Pajak naik jadi 11%', true);
update public.app_settings set value = '11' where key = 'tax.default_rate';
commit;
select t.ok((select old_data ->> 'value' = '0' and new_data ->> 'value' = '11'
                    and reason = 'Pajak naik jadi 11%' and actor_id = :'owner'
                    and changed_fields = array['value']
             from public.audit_logs
             where table_name = 'app_settings' and action = 'UPDATE' order by created_at desc limit 1),
            'audit: data sebelum/sesudah, alasan, dan pelaku tercatat');
select count(*) as n_before from public.audit_logs \gset
update public.app_settings set value = '11' where key = 'tax.default_rate';
select t.ok((select count(*) from public.audit_logs) = :n_before, 'audit: UPDATE tanpa perubahan tidak dicatat');
select t.ok(t.count($$select 1 from public.audit_logs where table_name = 'user_roles'$$) > 0, 'audit: perubahan role tercatat');
select t.fails($$update public.audit_logs set reason = 'x'$$, 'OWNER tidak bisa mengubah audit log');
select t.fails($$delete from public.audit_logs$$, 'OWNER tidak bisa menghapus audit log');
select t.login(:'kasir');
select t.ok(t.count('select 1 from public.audit_logs') = 0, 'KASIR tidak melihat audit log');
select t.logout();
select t.fails($$update public.audit_logs set reason = 'x'$$, 'bahkan superuser tidak bisa mengubah audit log (trigger)');
select t.fails($$truncate public.audit_logs$$, 'TRUNCATE audit log ditolak');

-- ------------------------------------------------------------------ Penomoran dokumen
select t.logout();
select t.ok(app.next_doc_number(:'company_id', 'sale', date '2026-12-11') = 'INV/2612/00001', 'nomor pertama INV/2612/00001');
select t.ok(app.next_doc_number(:'company_id', 'sale', date '2026-12-20') = 'INV/2612/00002', 'nomor berlanjut dalam bulan sama');
select t.ok(app.next_doc_number(:'company_id', 'sale', date '2027-01-02') = 'INV/2701/00001', 'nomor reset tiap bulan');
select t.ok(app.next_doc_number(:'company_id', 'purchase_order', date '2026-12-11') = 'PO/2612/00001', 'urutan terpisah per jenis dokumen');
select t.login(:'owner');
select t.fails($$select app.next_doc_number(gen_random_uuid(), 'sale')$$, 'klien tidak bisa memanggil penomoran langsung');

-- ------------------------------------------------------------------ Idempotency
select t.logout();
select * from app.idempotency_begin(:'company_id', 'pos_sale', 'key-12345678', 'hash-a') \gset first_
select t.ok(:'first_is_new'::boolean, 'idempotency: permintaan pertama diproses');
select app.idempotency_complete(:'company_id', 'pos_sale', 'key-12345678', '{"sale_no":"INV/2612/00001"}');
select * from app.idempotency_begin(:'company_id', 'pos_sale', 'key-12345678', 'hash-a') \gset again_
select t.ok(not :'again_is_new'::boolean and :'again_response'::jsonb ->> 'sale_no' = 'INV/2612/00001',
            'idempotency: permintaan ulang mengembalikan hasil tersimpan');
select t.fails(format($$select * from app.idempotency_begin(%L, 'pos_sale', 'key-12345678', 'hash-BEDA')$$, :'company_id'),
  'idempotency: key sama dengan isi berbeda ditolak');

-- ------------------------------------------------------------------ Isolasi antar perusahaan
insert into auth.users (id, email) values (:'bossb', 'b@other.test');
insert into public.companies (id, name) values ('bbbbbbbb-1111-0000-0000-000000000001', 'PT Lain');
update public.profiles set company_id = 'bbbbbbbb-1111-0000-0000-000000000001' where id = :'bossb';
insert into public.app_settings (company_id, key, value) values ('bbbbbbbb-1111-0000-0000-000000000001', 'tax.default_rate', '5');
insert into public.user_permission_overrides (company_id, user_id, permission_id, granted)
select 'bbbbbbbb-1111-0000-0000-000000000001', :'bossb', id, true from public.permissions where code in ('audit.view', 'users.view', 'settings.manage');

select t.login(:'bossb');
select t.ok(t.count('select 1 from public.companies') = 1, 'perusahaan lain hanya melihat dirinya sendiri');
select t.ok(t.count($$select 1 from public.app_settings where company_id <> 'bbbbbbbb-1111-0000-0000-000000000001'$$) = 0, 'pengaturan perusahaan lain tidak terlihat');
select t.ok(t.count($$select 1 from public.audit_logs where company_id <> 'bbbbbbbb-1111-0000-0000-000000000001'$$) = 0, 'audit perusahaan lain tidak terlihat');
select t.ok(t.count('select 1 from public.profiles') = 1, 'profil perusahaan lain tidak terlihat');
with u as (update public.app_settings set value = '0' where key = 'tax.default_rate' returning company_id)
select t.ok((select count(*) from u where company_id = :'company_id') = 0, 'tidak bisa mengubah pengaturan perusahaan lain');
select t.login(:'owner');
select t.ok(t.count($$select 1 from public.app_settings where company_id = 'bbbbbbbb-1111-0000-0000-000000000001'$$) = 0, 'OWNER tidak melihat data perusahaan lain');
select t.fails(format($$insert into public.user_roles (company_id, user_id, role_id)
  select %L, %L, id from public.roles where code = 'KASIR'$$, 'bbbbbbbb-1111-0000-0000-000000000001', :'bossb'),
  'tidak bisa menambah role ke perusahaan lain');

-- ------------------------------------------------------------------ Pengguna nonaktif
select t.login(:'owner');
update public.profiles set is_active = false where id = :'helper';
select t.login(:'helper');
select t.ok(app.current_company_id() is null and not app.has_permission('pos.use'), 'pengguna nonaktif tidak punya akses');
select t.login(:'owner');

-- ------------------------------------------------------------------ Notifikasi
select t.logout();
select t.ok(t.count(format($$select 1 from public.notifications where user_id = %L$$, :'owner')) = 1, 'notifikasi selamat datang dibuat');
select t.login(:'kasir');
select t.ok(t.count('select 1 from public.notifications') = 0, 'notifikasi hanya terlihat oleh pemiliknya');
select t.login(:'owner');
update public.notifications set is_read = true, read_at = now() where user_id = :'owner';
select t.fails($$update public.notifications set title = 'diubah'$$, 'klien tidak bisa mengubah isi notifikasi');

select t.logout();
\echo '=== SEMUA TES FONDASI LULUS ==='
