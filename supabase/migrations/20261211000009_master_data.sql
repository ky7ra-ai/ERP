-- =============================================================================
-- Migration 0009 — Master data (Tahap 2)
-- Satuan, kategori, merek, gudang, supplier, pelanggan, produk (+satuan alternatif,
-- harga per kanal, harga modal, riwayat harga, foto). RLS + audit + validasi.
--
-- Catatan desain:
--  * Harga modal ada di tabel terpisah (product_costs) agar dapat dilindungi izin
--    inventory.view_cost; RLS tidak bisa menyembunyikan kolom.
--  * Stok awal TIDAK disimpan di products. Stok hanya lahir dari stock ledger
--    (dokumen Saldo Awal di Tahap 4) supaya saldo selalu dapat ditelusuri.
--  * Produk tidak dapat dihapus lewat API; gunakan arsip (status = 'archived').
-- =============================================================================

-- ---------------------------------------------------------------- utilitas
create or replace function app.try_numeric(p_text text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_text is null or btrim(p_text) = '' then return null; end if;
  return replace(btrim(p_text), ',', '.')::numeric;
exception when others then
  return null;
end;
$$;

-- Kode otomatis pelanggan/supplier memakai penomoran dokumen tanpa reset periode.
create or replace function app.default_doc_prefix(p_doc_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_doc_type
    when 'sale'               then 'INV'
    when 'sales_return'       then 'SRT'
    when 'purchase_order'     then 'PO'
    when 'goods_receipt'      then 'GR'
    when 'purchase'           then 'PUR'
    when 'purchase_return'    then 'PRT'
    when 'supplier_payment'   then 'SPY'
    when 'customer_receipt'   then 'CRC'
    when 'stocktake'          then 'SOP'
    when 'stock_adjustment'   then 'ADJ'
    when 'stock_transfer'     then 'TRF'
    when 'cash_in'            then 'KM'
    when 'cash_out'           then 'KK'
    when 'cash_transfer'      then 'TRK'
    when 'journal'            then 'JV'
    when 'customer'           then 'CUS'
    when 'supplier'           then 'SUP'
    else upper(left(regexp_replace(p_doc_type, '[^a-z0-9]', '', 'g'), 6))
  end
$$;

create or replace function app.next_doc_number(
  p_company_id uuid,
  p_doc_type   text,
  p_date       date default ((now() at time zone 'Asia/Jakarta')::date)
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix  text;
  v_padding int  := 5;
  v_reset   text := case when p_doc_type in ('customer', 'supplier') then 'never' else 'monthly' end;
  v_period  text;
  v_number  bigint;
begin
  select c.prefix, c.padding, c.reset_period
    into v_prefix, v_padding, v_reset
  from public.document_sequence_configs c
  where c.company_id = p_company_id and c.doc_type = p_doc_type;

  if v_prefix is null then
    v_prefix  := app.default_doc_prefix(p_doc_type);
    v_padding := 5;
    v_reset   := case when p_doc_type in ('customer', 'supplier') then 'never' else 'monthly' end;
  end if;

  v_period := case v_reset
    when 'monthly' then to_char(p_date, 'YYMM')
    when 'yearly'  then to_char(p_date, 'YY')
    else 'ALL'
  end;

  insert into public.document_sequences as s (company_id, doc_type, period_key, last_number)
  values (p_company_id, p_doc_type, v_period, 1)
  on conflict (company_id, doc_type, period_key)
  do update set last_number = s.last_number + 1
  returning s.last_number into v_number;

  return v_prefix || '/'
      || case when v_period = 'ALL' then '' else v_period || '/' end
      || lpad(v_number::text, v_padding, '0');
end;
$$;

-- ------------------------------------------------------------------- units
create table public.units (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete restrict,
  code        text not null check (code ~ '^[A-Z0-9._-]{1,20}$'),
  name        text not null check (length(btrim(name)) > 0),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, id)
);

-- -------------------------------------------------------------- categories
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete restrict,
  parent_id   uuid,
  name        text not null check (length(btrim(name)) > 0),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, parent_id) references public.categories(company_id, id) on delete restrict
);
create unique index categories_name_uk on public.categories (company_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index categories_parent_idx on public.categories (company_id, parent_id);

create or replace function app.guard_category()
returns trigger
language plpgsql
set search_path = ''
as $$
declare v_cycle boolean;
begin
  new.name := btrim(new.name);
  if new.parent_id is not null then
    if new.parent_id = new.id then
      raise exception 'Kategori tidak boleh menjadi induk dirinya sendiri' using errcode = '23514';
    end if;
    with recursive up as (
      select c.id, c.parent_id from public.categories c where c.id = new.parent_id
      union all
      select c.id, c.parent_id from public.categories c join up on c.id = up.parent_id
    )
    select exists (select 1 from up where id = new.id) into v_cycle;
    if v_cycle then
      raise exception 'Hierarki kategori tidak boleh berputar (siklus)' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger trg_categories_guard before insert or update on public.categories
  for each row execute function app.guard_category();

-- ------------------------------------------------------------------ brands
create table public.brands (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete restrict,
  name        text not null check (length(btrim(name)) > 0),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, id)
);
create unique index brands_name_uk on public.brands (company_id, lower(name));

-- --------------------------------------------------------------- warehouses
create table public.warehouses (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete restrict,
  branch_id   uuid,
  code        text not null check (code ~ '^[A-Z0-9_-]{1,20}$'),
  name        text not null check (length(btrim(name)) > 0),
  address     text,
  is_default  boolean not null default false,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, id),
  foreign key (company_id, branch_id) references public.branches(company_id, id) on delete restrict
);
-- Tepat satu gudang bawaan per perusahaan.
create unique index warehouses_one_default_uk on public.warehouses (company_id) where is_default;

create table public.warehouse_locations (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null,
  warehouse_id  uuid not null,
  code          text not null check (code ~ '^[A-Z0-9._-]{1,30}$'),
  name          text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (company_id, id),
  unique (warehouse_id, code),
  foreign key (company_id, warehouse_id) references public.warehouses(company_id, id) on delete restrict
);

create or replace function app.guard_warehouse()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.is_default and not new.is_default
     and not exists (select 1 from public.warehouses w
                     where w.company_id = old.company_id and w.id <> old.id and w.is_default) then
    raise exception 'Harus ada satu gudang bawaan. Jadikan gudang lain bawaan terlebih dahulu.' using errcode = '23514';
  end if;
  if new.is_default and not new.is_active then
    raise exception 'Gudang bawaan harus aktif' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger trg_warehouses_guard before insert or update on public.warehouses
  for each row execute function app.guard_warehouse();

-- ---------------------------------------------------------------- suppliers
create table public.suppliers (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies(id) on delete restrict,
  code               text not null check (code ~ '^[A-Z0-9._/-]{1,30}$'),
  name               text not null check (length(btrim(name)) > 0),
  contact_person     text,
  phone              text,
  email              text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  address            text,
  payment_term_days  int not null default 0 check (payment_term_days between 0 and 365),
  notes              text,
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, id)
);
create index suppliers_name_trgm on public.suppliers using gin (name extensions.gin_trgm_ops);

-- ---------------------------------------------------------------- customers
create table public.customers (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete restrict,
  code          text not null check (code ~ '^[A-Z0-9._/-]{1,30}$'),
  name          text not null check (length(btrim(name)) > 0),
  phone         text,
  email         text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  address       text,
  credit_limit  numeric(18,2) not null default 0 check (credit_limit >= 0),
  notes         text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, code),
  unique (company_id, id)
);
create index customers_name_trgm  on public.customers using gin (name extensions.gin_trgm_ops);
create index customers_phone_idx  on public.customers (company_id, phone);

-- Kode otomatis bila kosong. Saldo piutang/utang TIDAK disimpan di sini: diturunkan
-- dari faktur terbuka & jurnal (Tahap 6) agar tidak bisa menyimpang dari pembukuan.
create or replace function app.fill_party_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  if new.code is null or btrim(new.code) = '' then
    new.code := app.next_doc_number(new.company_id, tg_argv[0]);
  else
    new.code := upper(btrim(new.code));
  end if;
  return new;
end;
$$;
create trigger trg_suppliers_code before insert on public.suppliers
  for each row execute function app.fill_party_code('supplier');
create trigger trg_customers_code before insert on public.customers
  for each row execute function app.fill_party_code('customer');

-- Kode tidak boleh diubah setelah dibuat (dipakai di dokumen & laporan).
create or replace function app.guard_party_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  if new.code is distinct from old.code and not app.is_system() then
    raise exception 'Kode tidak dapat diubah setelah dibuat' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger trg_suppliers_guard before update on public.suppliers
  for each row execute function app.guard_party_update();
create trigger trg_customers_guard before update on public.customers
  for each row execute function app.guard_party_update();

-- ----------------------------------------------------------------- products
create table public.products (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references public.companies(id) on delete restrict,
  sku                   text not null check (sku ~ '^[A-Z0-9._/-]{1,50}$'),
  barcode               text check (barcode is null or barcode ~ '^[A-Za-z0-9._-]{1,64}$'),
  name                  text not null check (length(btrim(name)) > 0),
  description           text,
  category_id           uuid,
  brand_id              uuid,
  base_unit_id          uuid not null,
  min_stock             numeric(18,4) not null default 0 check (min_stock >= 0),
  max_stock             numeric(18,4) check (max_stock is null or max_stock >= min_stock),
  main_supplier_id      uuid,
  default_warehouse_id  uuid,
  default_location_id   uuid,
  status                text not null default 'active' check (status in ('active', 'archived')),
  archived_at           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, category_id)           references public.categories(company_id, id)  on delete restrict,
  foreign key (company_id, brand_id)              references public.brands(company_id, id)      on delete restrict,
  foreign key (company_id, base_unit_id)          references public.units(company_id, id)       on delete restrict,
  foreign key (company_id, main_supplier_id)      references public.suppliers(company_id, id)   on delete restrict,
  foreign key (company_id, default_warehouse_id)  references public.warehouses(company_id, id)  on delete restrict,
  foreign key (company_id, default_location_id)   references public.warehouse_locations(company_id, id) on delete restrict
);
create unique index products_sku_uk     on public.products (company_id, sku);
create unique index products_barcode_uk on public.products (company_id, barcode) where barcode is not null;
create index products_name_trgm  on public.products using gin (name extensions.gin_trgm_ops);
create index products_sku_trgm   on public.products using gin (sku extensions.gin_trgm_ops);
create index products_category_idx on public.products (company_id, category_id);
create index products_brand_idx    on public.products (company_id, brand_id);
create index products_supplier_idx on public.products (company_id, main_supplier_id);
create index products_status_idx   on public.products (company_id, status);

create table public.product_units (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null,
  product_id      uuid not null,
  unit_id         uuid not null,
  factor_to_base  numeric(18,4) not null check (factor_to_base > 0),
  barcode         text check (barcode is null or barcode ~ '^[A-Za-z0-9._-]{1,64}$'),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (product_id, unit_id),
  unique (company_id, id),
  foreign key (company_id, product_id) references public.products(company_id, id) on delete cascade,
  foreign key (company_id, unit_id)    references public.units(company_id, id)    on delete restrict
);
create unique index product_units_barcode_uk on public.product_units (company_id, barcode) where barcode is not null;
create index product_units_unit_idx on public.product_units (company_id, unit_id);

-- Harga jual per kanal (per satuan dasar; harga satuan alternatif = harga × faktor kecuali diubah kasir).
create table public.product_prices (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null,
  product_id  uuid not null,
  channel     text not null check (channel in ('offline', 'shopee', 'tokopedia')),
  price       numeric(18,2) not null check (price >= 0),
  updated_at  timestamptz not null default now(),
  unique (product_id, channel),
  foreign key (company_id, product_id) references public.products(company_id, id) on delete cascade
);
create index product_prices_company_idx on public.product_prices (company_id, product_id);

-- Harga modal acuan (diisi manual/impor; HPP rata-rata sebenarnya dihitung dari ledger di Tahap 4).
create table public.product_costs (
  product_id  uuid primary key,
  company_id  uuid not null,
  cost_price  numeric(18,4) not null default 0 check (cost_price >= 0),
  updated_at  timestamptz not null default now(),
  foreign key (company_id, product_id) references public.products(company_id, id) on delete cascade
);
create index product_costs_company_idx on public.product_costs (company_id);

create table public.product_price_history (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null,
  product_id  uuid not null,
  price_type  text not null check (price_type in ('cost', 'offline', 'shopee', 'tokopedia')),
  old_price   numeric(18,4),
  new_price   numeric(18,4) not null,
  reason      text,
  changed_by  uuid,
  changed_at  timestamptz not null default now(),
  foreign key (company_id, product_id) references public.products(company_id, id) on delete cascade
);
create index product_price_history_idx on public.product_price_history (company_id, product_id, changed_at desc);
create trigger trg_price_history_immutable before update or delete on public.product_price_history
  for each row execute function app.block_mutation();

create table public.product_images (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null,
  product_id    uuid not null,
  storage_path  text not null check (storage_path like company_id::text || '/%'),
  is_primary    boolean not null default false,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  unique (storage_path),
  foreign key (company_id, product_id) references public.products(company_id, id) on delete cascade
);
create unique index product_images_one_primary_uk on public.product_images (product_id) where is_primary;
create index product_images_product_idx on public.product_images (company_id, product_id);

-- ------------------------------------------------------- validasi produk
-- Barcode harus unik lintas produk DAN lintas satuan alternatif.
-- SECURITY DEFINER agar pemeriksaan lintas tabel tidak bergantung pada izin baca pemanggil.
-- Pengguna login hanya boleh memeriksa perusahaannya sendiri (mencegah mengintip barcode
-- perusahaan lain lewat pesan galat); konteks sistem (auth.uid() null) memeriksa penuh.
create or replace function app.barcode_in_use(
  p_company uuid, p_barcode text, p_exclude_product uuid, p_exclude_unit uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_barcode is null then return false; end if;
  if auth.uid() is not null and p_company is distinct from app.current_company_id() then
    return false;
  end if;
  return exists (select 1 from public.products p
                 where p.company_id = p_company and p.barcode = p_barcode
                   and p.id is distinct from p_exclude_product)
      or exists (select 1 from public.product_units u
                 where u.company_id = p_company and u.barcode = p_barcode
                   and u.id is distinct from p_exclude_unit);
end;
$$;

create or replace function app.guard_product()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.sku  := upper(btrim(new.sku));
  new.name := btrim(new.name);
  new.barcode := nullif(btrim(coalesce(new.barcode, '')), '');

  if new.barcode is not null
     and app.barcode_in_use(new.company_id, new.barcode, new.id, null) then
    raise exception 'Barcode % sudah dipakai produk/satuan lain', new.barcode using errcode = '23505';
  end if;

  if new.default_location_id is not null and not exists (
       select 1 from public.warehouse_locations l
       where l.id = new.default_location_id
         and l.warehouse_id is not distinct from new.default_warehouse_id) then
    raise exception 'Lokasi tidak berada di gudang yang dipilih' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' then
    if new.base_unit_id is distinct from old.base_unit_id and not app.is_system() then
      raise exception 'Satuan dasar tidak dapat diubah setelah produk dibuat (akan merusak riwayat stok)' using errcode = '23514';
    end if;
    if new.status is distinct from old.status and not app.is_system()
       and not app.has_permission('products.archive') then
      raise exception 'Tidak berwenang mengarsipkan/mengaktifkan produk' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' and new.status = 'archived' and not app.is_system()
     and not app.has_permission('products.archive') then
    raise exception 'Tidak berwenang membuat produk berstatus arsip' using errcode = '42501';
  end if;

  new.archived_at := case when new.status = 'archived' then coalesce(new.archived_at, now()) else null end;
  return new;
end;
$$;
create trigger trg_products_guard before insert or update on public.products
  for each row execute function app.guard_product();

create or replace function app.guard_product_unit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare v_base uuid;
begin
  new.barcode := nullif(btrim(coalesce(new.barcode, '')), '');
  select p.base_unit_id into v_base from public.products p where p.id = new.product_id;
  if new.unit_id = v_base then
    raise exception 'Satuan alternatif tidak boleh sama dengan satuan dasar' using errcode = '23514';
  end if;
  if new.barcode is not null
     and app.barcode_in_use(new.company_id, new.barcode, null, new.id) then
    raise exception 'Barcode % sudah dipakai produk/satuan lain', new.barcode using errcode = '23505';
  end if;
  return new;
end;
$$;
create trigger trg_product_units_guard before insert or update on public.product_units
  for each row execute function app.guard_product_unit();

-- Riwayat perubahan harga otomatis.
create or replace function app.log_price_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_old  numeric;
  v_new  numeric;
begin
  if tg_table_name = 'product_prices' then
    v_type := new.channel; v_new := new.price;
    if tg_op = 'UPDATE' then v_old := old.price; end if;
  else
    v_type := 'cost'; v_new := new.cost_price;
    if tg_op = 'UPDATE' then v_old := old.cost_price; end if;
  end if;

  if tg_op = 'UPDATE' and v_old is not distinct from v_new then
    return new;
  end if;

  insert into public.product_price_history (company_id, product_id, price_type, old_price, new_price, reason, changed_by)
  values (new.company_id, new.product_id, v_type, v_old, v_new,
          nullif(btrim(coalesce(current_setting('app.change_reason', true), '')), ''), auth.uid());
  return new;
end;
$$;
create trigger trg_product_prices_history after insert or update on public.product_prices
  for each row execute function app.log_price_change();
create trigger trg_product_costs_history after insert or update on public.product_costs
  for each row execute function app.log_price_change();

-- ---------------------------------------------- updated_at & audit
do $$
declare t text;
begin
  foreach t in array array['units','categories','brands','warehouses','suppliers','customers',
                           'products','product_units','product_prices','product_costs']
  loop
    execute format('create trigger trg_%I_updated before update on public.%I for each row execute function app.set_updated_at()', t, t);
  end loop;
  foreach t in array array['units','categories','brands','warehouses','warehouse_locations','suppliers',
                           'customers','products','product_units','product_prices','product_costs','product_images']
  loop
    execute format('create trigger trg_audit after insert or update or delete on public.%I for each row execute function app.audit_trigger()', t);
  end loop;
end $$;

-- ------------------------------------------------------------------- RLS
do $$
declare t text;
begin
  foreach t in array array['units','categories','brands','warehouses','warehouse_locations','suppliers',
                           'customers','products','product_units','product_prices','product_costs',
                           'product_price_history','product_images']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Master umum: baca = master.view, tulis = master.manage.
do $$
declare t text;
begin
  foreach t in array array['units','categories','brands','warehouses','warehouse_locations']
  loop
    execute format($f$create policy %1$s_select on public.%1$I for select to authenticated
      using (company_id = app.current_company_id() and app.has_permission('master.view'))$f$, t);
    execute format($f$create policy %1$s_insert on public.%1$I for insert to authenticated
      with check (company_id = app.current_company_id() and app.has_permission('master.manage'))$f$, t);
    execute format($f$create policy %1$s_update on public.%1$I for update to authenticated
      using (company_id = app.current_company_id() and app.has_permission('master.manage'))
      with check (company_id = app.current_company_id())$f$, t);
    execute format($f$create policy %1$s_delete on public.%1$I for delete to authenticated
      using (company_id = app.current_company_id() and app.has_permission('master.manage'))$f$, t);
  end loop;
end $$;

-- Supplier & pelanggan.
create policy suppliers_select on public.suppliers for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('suppliers.view'));
create policy suppliers_insert on public.suppliers for insert to authenticated
  with check (company_id = app.current_company_id() and app.has_permission('suppliers.manage'));
create policy suppliers_update on public.suppliers for update to authenticated
  using (company_id = app.current_company_id() and app.has_permission('suppliers.manage'))
  with check (company_id = app.current_company_id());
create policy suppliers_delete on public.suppliers for delete to authenticated
  using (company_id = app.current_company_id() and app.has_permission('suppliers.manage'));

create policy customers_select on public.customers for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('customers.view'));
create policy customers_insert on public.customers for insert to authenticated
  with check (company_id = app.current_company_id() and app.has_permission('customers.manage'));
create policy customers_update on public.customers for update to authenticated
  using (company_id = app.current_company_id() and app.has_permission('customers.manage'))
  with check (company_id = app.current_company_id());
create policy customers_delete on public.customers for delete to authenticated
  using (company_id = app.current_company_id() and app.has_permission('customers.manage'));

-- Produk: TIDAK ada policy DELETE (hanya arsip).
create policy products_select on public.products for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('products.view'));
create policy products_insert on public.products for insert to authenticated
  with check (company_id = app.current_company_id() and app.has_permission('products.create'));
create policy products_update on public.products for update to authenticated
  using (company_id = app.current_company_id() and app.has_permission('products.update'))
  with check (company_id = app.current_company_id());
revoke delete on public.products from authenticated;

-- Satuan alternatif & foto mengikuti izin ubah produk.
create policy product_units_select on public.product_units for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('products.view'));
create policy product_units_write on public.product_units for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('products.update'))
  with check (company_id = app.current_company_id() and app.has_permission('products.update'));

create policy product_images_select on public.product_images for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('products.view'));
create policy product_images_write on public.product_images for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('products.update'))
  with check (company_id = app.current_company_id() and app.has_permission('products.update'));

-- Harga jual: baca products.view, tulis products.price_update.
create policy product_prices_select on public.product_prices for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('products.view'));
create policy product_prices_write on public.product_prices for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('products.price_update'))
  with check (company_id = app.current_company_id() and app.has_permission('products.price_update'));

-- Harga modal: HANYA pemegang inventory.view_cost yang dapat membaca.
create policy product_costs_select on public.product_costs for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('inventory.view_cost'));
create policy product_costs_write on public.product_costs for all to authenticated
  using (company_id = app.current_company_id() and app.has_permission('products.price_update')
         and app.has_permission('inventory.view_cost'))
  with check (company_id = app.current_company_id() and app.has_permission('products.price_update')
              and app.has_permission('inventory.view_cost'));

-- Riwayat harga: baris 'cost' butuh inventory.view_cost. Tidak ada INSERT/UPDATE/DELETE dari klien.
create policy price_history_select on public.product_price_history for select to authenticated
  using (
    company_id = app.current_company_id()
    and app.has_permission('products.view')
    and (price_type <> 'cost' or app.has_permission('inventory.view_cost'))
  );
revoke insert, update, delete on public.product_price_history from authenticated;

revoke execute on all functions in schema app from public, anon;
grant execute on function app.try_numeric(text) to authenticated, service_role;
grant execute on function app.barcode_in_use(uuid, text, uuid, uuid) to authenticated, service_role;
grant execute on function app.next_doc_number(uuid, text, date) to service_role;

-- --------------------------------------------- seed otomatis untuk perusahaan baru
-- Satuan umum toko elektronik + satu gudang bawaan.
create or replace function app.seed_company_master(p_company uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.units (company_id, code, name)
  select p_company, u.code, u.name
  from (values ('PCS','Pieces'), ('BOX','Box'), ('DUS','Dus'), ('LUSIN','Lusin'), ('SET','Set'),
               ('PAK','Pak'), ('ROLL','Roll'), ('METER','Meter'), ('BTL','Botol'), ('UNIT','Unit')) as u(code, name)
  on conflict (company_id, code) do nothing;

  insert into public.warehouses (company_id, code, name, is_default)
  select p_company, 'GD-UTAMA', 'Gudang Utama', true
  where not exists (select 1 from public.warehouses w where w.company_id = p_company);
end;
$$;

create or replace function app.trg_seed_company_master()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.seed_company_master(new.id);
  return new;
end;
$$;
create trigger trg_companies_seed_master after insert on public.companies
  for each row execute function app.trg_seed_company_master();

-- Perusahaan yang sudah ada (bila ada) ikut mendapat seed.
do $$
declare c record;
begin
  for c in select id from public.companies loop
    perform app.seed_company_master(c.id);
  end loop;
end $$;
