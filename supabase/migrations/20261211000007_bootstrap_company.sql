-- =============================================================================
-- Migration 0007 — Setup perusahaan pertama & RPC untuk frontend
-- =============================================================================

-- Dipanggil SEKALI oleh akun pertama yang login setelah database kosong.
-- Membuat perusahaan, cabang pusat, 4 role sistem (OWNER/ADMIN/KASIR/GUDANG) beserta izin
-- default, pengaturan default, konfigurasi penomoran, lalu menjadikan pemanggil OWNER.
create or replace function public.setup_first_company(
  p_company_name text,
  p_full_name    text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_company uuid;
  v_branch  uuid;
  v_role    uuid;
  v_owner   uuid;
  r         record;
begin
  if v_uid is null then
    raise exception 'Anda harus login' using errcode = '28000';
  end if;
  if p_company_name is null or length(btrim(p_company_name)) = 0 then
    raise exception 'Nama perusahaan wajib diisi' using errcode = '22023';
  end if;

  -- Serialisasi: dua pemanggil bersamaan tidak boleh sama-sama lolos.
  perform pg_advisory_xact_lock(hashtext('edison.setup_first_company'));

  if exists (select 1 from public.companies) then
    raise exception 'Perusahaan sudah diatur. Minta OWNER menambahkan akun Anda.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'Profil akun tidak ditemukan' using errcode = '22023';
  end if;

  insert into public.companies (name, legal_name)
  values (btrim(p_company_name), btrim(p_company_name))
  returning id into v_company;

  insert into public.branches (company_id, code, name)
  values (v_company, 'PUSAT', 'Toko Pusat')
  returning id into v_branch;

  for r in select * from (values
      ('OWNER',  'Pemilik',  'Akses penuh ke seluruh modul'),
      ('ADMIN',  'Admin',    'Mengelola master barang, pembelian, penjualan, stok, laporan'),
      ('KASIR',  'Kasir',    'Mengoperasikan POS'),
      ('GUDANG', 'Gudang',   'Penerimaan barang, stok, stock opname')
    ) as t(code, name, description)
  loop
    insert into public.roles (company_id, code, name, description, is_system)
    values (v_company, r.code, r.name, r.description, true)
    returning id into v_role;

    insert into public.role_permissions (role_id, permission_id)
    select v_role, pm.id
    from public.permissions pm
    where pm.code in (select app.default_role_permission_codes(r.code));

    if r.code = 'OWNER' then v_owner := v_role; end if;
  end loop;

  update public.profiles
     set company_id = v_company,
         default_branch_id = v_branch,
         full_name = coalesce(nullif(btrim(p_full_name), ''), full_name)
   where id = v_uid;

  insert into public.user_roles (company_id, user_id, role_id, created_by)
  values (v_company, v_uid, v_owner, v_uid);

  insert into public.app_settings (company_id, key, value, description) values
    (v_company, 'locale',                              '{"language":"id","timezone":"Asia/Jakarta","date_format":"DD/MM/YYYY","currency":"IDR"}', 'Bahasa, zona waktu, format tanggal, mata uang'),
    (v_company, 'tax.default_rate',                    '0',      'Tarif pajak default POS (%). Isi 11 bila PKP.'),
    (v_company, 'tax.price_includes_tax',              'false',  'Harga jual sudah termasuk pajak'),
    (v_company, 'inventory.allow_negative_stock',      'false',  'Izinkan stok negatif'),
    (v_company, 'inventory.freeze_warehouse_on_stocktake', 'false', 'Blokir transaksi gudang selama opname'),
    (v_company, 'pos.allow_partial_payment',           'false',  'Izinkan pembayaran sebagian / kredit di POS'),
    (v_company, 'pos.receipt_width_mm',                '80',     'Lebar struk: 58 atau 80'),
    (v_company, 'pos.max_discount_percent',            '10',     'Diskon maksimum kasir tanpa persetujuan (%)'),
    (v_company, 'marketplace.stock_policy',            '"pooled"','pooled | split | hybrid'),
    (v_company, 'marketplace.deduct_on',               '"payment_verified"', 'order_created | payment_verified | follow_marketplace_status'),
    (v_company, 'marketplace.recognize_sale_on',       '"completed"', 'completed | shipped | paid'),
    (v_company, 'marketplace.default_buffer',          '0',      'Buffer stok default untuk listing marketplace'),
    (v_company, 'accounting.fiscal_year_start_month',  '1',      'Bulan awal tahun buku');

  insert into public.document_sequence_configs (company_id, doc_type, prefix)
  select v_company, t.doc_type, app.default_doc_prefix(t.doc_type)
  from (values ('sale'), ('sales_return'), ('purchase_order'), ('goods_receipt'), ('purchase'),
               ('purchase_return'), ('supplier_payment'), ('customer_receipt'), ('stocktake'),
               ('stock_adjustment'), ('stock_transfer'), ('cash_in'), ('cash_out'),
               ('cash_transfer'), ('journal')) as t(doc_type);

  insert into public.notifications (company_id, user_id, type, title, body)
  values (v_company, v_uid, 'success', 'Selamat datang di EDISON BUSINESS MANAGEMENT',
          'Perusahaan berhasil dibuat. Lanjutkan dengan mengisi master data.');

  return v_company;
end;
$$;

-- Ringkasan akses pengguna saat ini, dipakai frontend untuk menyusun menu.
-- (Menu hanyalah kenyamanan UI; penegakan sebenarnya ada di RLS/RPC.)
create or replace function public.my_access()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id',      p.id,
    'full_name',    p.full_name,
    'company_id',   p.company_id,
    'company_name', c.name,
    'is_active',    p.is_active,
    'roles', coalesce((
      select jsonb_agg(r.code order by r.code)
      from public.user_roles ur join public.roles r on r.id = ur.role_id
      where ur.user_id = p.id), '[]'::jsonb),
    'permissions', coalesce((
      select jsonb_agg(pm.code order by pm.code)
      from public.permissions pm
      where p.is_active and app.has_permission(pm.code)), '[]'::jsonb)
  )
  from public.profiles p
  left join public.companies c on c.id = p.company_id
  where p.id = auth.uid()
$$;

revoke execute on function public.setup_first_company(text, text) from public, anon;
revoke execute on function public.my_access() from public, anon;
grant  execute on function public.setup_first_company(text, text) to authenticated;
grant  execute on function public.my_access() to authenticated;
