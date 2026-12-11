-- =============================================================================
-- Migration 0010 — RPC master data: import produk, ubah harga, arsip produk
-- Semua fungsi SECURITY INVOKER: RLS & izin tabel tetap berlaku untuk pemanggil.
-- =============================================================================

-- ---------------------------------------------------------------- arsip produk
create or replace function public.set_product_status(
  p_product_id uuid,
  p_status     text,
  p_reason     text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_status not in ('active', 'archived') then
    raise exception 'Status harus active atau archived' using errcode = '22023';
  end if;
  if p_status = 'archived' and (p_reason is null or btrim(p_reason) = '') then
    raise exception 'Alasan pengarsipan wajib diisi' using errcode = '22023';
  end if;

  perform set_config('app.change_reason', coalesce(btrim(p_reason), ''), true);
  update public.products set status = p_status where id = p_product_id;
  if not found then
    raise exception 'Produk tidak ditemukan atau Anda tidak berwenang' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------- ubah harga
-- p_prices: {"offline": 150000, "shopee": 160000, "tokopedia": 160000} (kunci yang tidak ada = tidak diubah)
-- p_cost  : harga modal acuan (null = tidak diubah)
create or replace function public.update_product_prices(
  p_product_id uuid,
  p_prices     jsonb default '{}'::jsonb,
  p_cost       numeric default null,
  p_reason     text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_ch      text;
  v_val     numeric;
begin
  if not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'Produk tidak ditemukan atau Anda tidak berwenang' using errcode = '42501';
  end if;

  perform set_config('app.change_reason', coalesce(btrim(p_reason), ''), true);

  for v_ch in select jsonb_object_keys(coalesce(p_prices, '{}'::jsonb)) loop
    if v_ch not in ('offline', 'shopee', 'tokopedia') then
      raise exception 'Kanal harga tidak dikenal: %', v_ch using errcode = '22023';
    end if;
    v_val := app.try_numeric(p_prices ->> v_ch);
    if v_val is null or v_val < 0 then
      raise exception 'Harga % tidak valid', v_ch using errcode = '22023';
    end if;
    insert into public.product_prices (company_id, product_id, channel, price)
    values (v_company, p_product_id, v_ch, v_val)
    on conflict (product_id, channel) do update set price = excluded.price;
  end loop;

  if p_cost is not null then
    if p_cost < 0 then raise exception 'Harga modal tidak valid' using errcode = '22023'; end if;
    insert into public.product_costs (company_id, product_id, cost_price)
    values (v_company, p_product_id, p_cost)
    on conflict (product_id) do update set cost_price = excluded.cost_price;
  end if;
end;
$$;

-- --------------------------------------------------------------- import produk
-- p_rows: array objek dengan kunci:
--   sku*, name*, barcode, category, brand, unit, description, min_stock, max_stock,
--   cost_price, price_offline, price_shopee, price_tokopedia
-- Sel kosong = tidak mengubah nilai yang ada (produk lama) / memakai default (produk baru).
-- Semua-atau-tidak-sama-sekali: bila ada satu baris salah, tidak ada data yang tersimpan.
-- p_dry_run = true hanya memvalidasi. Stok awal TIDAK diimpor (lihat Saldo Awal, Tahap 4).
create or replace function public.import_products(
  p_rows    jsonb,
  p_dry_run boolean default true
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_company  uuid := app.current_company_id();
  v_max_rows constant int := 5000;
  v_errors   jsonb := '[]'::jsonb;
  v_norm     jsonb := '[]'::jsonb;
  v_seen_sku text[] := '{}';
  v_seen_bc  text[] := '{}';
  v_ins int := 0;
  v_upd int := 0;
  r          record;
  v_i        int;
  v_sku text; v_name text; v_bc text; v_cat text; v_brand text; v_unit text; v_desc text;
  v_min numeric; v_max numeric; v_cost numeric; v_po numeric; v_ps numeric; v_pt numeric;
  v_exist    public.products%rowtype;
  v_unit_id  uuid;
  v_cat_id   uuid;
  v_brand_id uuid;
  v_pid      uuid;
  v_wh       uuid;
  v_msgs     text[];
  v_raw      text;
begin
  if v_company is null or not app.has_permission('products.import') then
    raise exception 'Anda tidak berwenang mengimpor produk' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Data impor harus berupa array baris' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) = 0 then
    raise exception 'Tidak ada baris untuk diimpor' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > v_max_rows then
    raise exception 'Maksimal % baris per impor', v_max_rows using errcode = '22023';
  end if;

  -- ------------------------------------------------------- tahap validasi
  for r in select e.value as j, e.ordinality as n from jsonb_array_elements(p_rows) with ordinality e loop
    v_msgs := '{}';
    v_sku   := upper(btrim(coalesce(r.j ->> 'sku', '')));
    v_name  := btrim(coalesce(r.j ->> 'name', ''));
    v_bc    := nullif(btrim(coalesce(r.j ->> 'barcode', '')), '');
    v_cat   := nullif(btrim(coalesce(r.j ->> 'category', '')), '');
    v_brand := nullif(btrim(coalesce(r.j ->> 'brand', '')), '');
    v_unit  := nullif(upper(btrim(coalesce(r.j ->> 'unit', ''))), '');
    v_desc  := nullif(btrim(coalesce(r.j ->> 'description', '')), '');

    if v_sku = '' then v_msgs := array_append(v_msgs, ('SKU wajib diisi')::text);
    elsif v_sku !~ '^[A-Z0-9._/-]{1,50}$' then v_msgs := array_append(v_msgs, ('SKU hanya boleh huruf, angka, titik, garis, garis miring (maks 50)')::text);
    elsif v_sku = any (v_seen_sku) then v_msgs := array_append(v_msgs, ('SKU ganda di dalam file')::text);
    end if;
    v_seen_sku := v_seen_sku || v_sku;

    if v_name = '' then v_msgs := array_append(v_msgs, ('Nama barang wajib diisi')::text); end if;

    if v_bc is not null then
      if v_bc !~ '^[A-Za-z0-9._-]{1,64}$' then v_msgs := array_append(v_msgs, ('Format barcode tidak valid')::text);
      elsif v_bc = any (v_seen_bc) then v_msgs := array_append(v_msgs, ('Barcode ganda di dalam file')::text);
      elsif exists (select 1 from public.products p
                    where p.company_id = v_company and p.barcode = v_bc and p.sku <> v_sku)
         or exists (select 1 from public.product_units u where u.company_id = v_company and u.barcode = v_bc)
      then v_msgs := array_append(v_msgs, (('Barcode ' || v_bc || ' sudah dipakai produk/satuan lain'))::text);
      end if;
      v_seen_bc := v_seen_bc || v_bc;
    end if;

    v_min := null; v_max := null; v_cost := null; v_po := null; v_ps := null; v_pt := null;
    foreach v_raw in array array['min_stock','max_stock','cost_price','price_offline','price_shopee','price_tokopedia'] loop
      if nullif(btrim(coalesce(r.j ->> v_raw, '')), '') is not null then
        if app.try_numeric(r.j ->> v_raw) is null then
          v_msgs := array_append(v_msgs, (('Kolom ' || v_raw || ' bukan angka'))::text);
        elsif app.try_numeric(r.j ->> v_raw) < 0 then
          v_msgs := array_append(v_msgs, (('Kolom ' || v_raw || ' tidak boleh negatif'))::text);
        else
          case v_raw
            when 'min_stock'       then v_min  := app.try_numeric(r.j ->> v_raw);
            when 'max_stock'       then v_max  := app.try_numeric(r.j ->> v_raw);
            when 'cost_price'      then v_cost := app.try_numeric(r.j ->> v_raw);
            when 'price_offline'   then v_po   := app.try_numeric(r.j ->> v_raw);
            when 'price_shopee'    then v_ps   := app.try_numeric(r.j ->> v_raw);
            when 'price_tokopedia' then v_pt   := app.try_numeric(r.j ->> v_raw);
          end case;
        end if;
      end if;
    end loop;
    if v_max is not null and v_max < coalesce(v_min, 0) then
      v_msgs := array_append(v_msgs, ('Stok maksimum tidak boleh lebih kecil dari stok minimum')::text);
    end if;

    select * into v_exist from public.products p where p.company_id = v_company and p.sku = v_sku;
    if found then
      v_upd := v_upd + 1;
      if v_unit is not null and not exists (
           select 1 from public.units u where u.id = v_exist.base_unit_id and u.code = v_unit) then
        v_msgs := array_append(v_msgs, ('Satuan dasar produk yang sudah ada tidak dapat diubah lewat impor')::text);
      end if;
      if v_max is not null and v_max < coalesce(v_min, v_exist.min_stock) then
        v_msgs := array_append(v_msgs, ('Stok maksimum lebih kecil dari stok minimum')::text);
      end if;
    else
      v_ins := v_ins + 1;
    end if;

    if v_unit is not null and v_unit !~ '^[A-Z0-9._-]{1,20}$' then
      v_msgs := array_append(v_msgs, ('Kode satuan tidak valid')::text);
    end if;

    if array_length(v_msgs, 1) is not null then
      v_errors := v_errors || jsonb_build_object('row', r.n + 1, 'sku', v_sku, 'messages', to_jsonb(v_msgs));
    else
      v_norm := v_norm || jsonb_build_object(
        'sku', v_sku, 'name', v_name, 'barcode', v_bc, 'category', v_cat, 'brand', v_brand,
        'unit', v_unit, 'description', v_desc, 'min', v_min, 'max', v_max, 'cost', v_cost,
        'po', v_po, 'ps', v_ps, 'pt', v_pt);
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 0 or p_dry_run then
    return jsonb_build_object(
      'dry_run', p_dry_run, 'applied', false, 'total', jsonb_array_length(p_rows),
      'would_insert', v_ins, 'would_update', v_upd, 'errors', v_errors);
  end if;

  -- --------------------------------------------------------- tahap tulis
  perform set_config('app.change_reason', 'Import Excel', true);
  select w.id into v_wh from public.warehouses w where w.company_id = v_company and w.is_default;

  for r in select e.value as j from jsonb_array_elements(v_norm) e loop
    v_unit_id := null; v_cat_id := null; v_brand_id := null;

    if r.j ->> 'category' is not null then
      select c.id into v_cat_id from public.categories c
      where c.company_id = v_company and c.parent_id is null and lower(c.name) = lower(r.j ->> 'category');
      if v_cat_id is null then
        insert into public.categories (company_id, name) values (v_company, r.j ->> 'category') returning id into v_cat_id;
      end if;
    end if;
    if r.j ->> 'brand' is not null then
      select b.id into v_brand_id from public.brands b
      where b.company_id = v_company and lower(b.name) = lower(r.j ->> 'brand');
      if v_brand_id is null then
        insert into public.brands (company_id, name) values (v_company, r.j ->> 'brand') returning id into v_brand_id;
      end if;
    end if;
    if r.j ->> 'unit' is not null then
      select u.id into v_unit_id from public.units u where u.company_id = v_company and u.code = r.j ->> 'unit';
      if v_unit_id is null then
        insert into public.units (company_id, code, name) values (v_company, r.j ->> 'unit', r.j ->> 'unit') returning id into v_unit_id;
      end if;
    end if;

    select p.id into v_pid from public.products p where p.company_id = v_company and p.sku = r.j ->> 'sku';
    if v_pid is null then
      if v_unit_id is null then
        select u.id into v_unit_id from public.units u where u.company_id = v_company and u.code = 'PCS';
        if v_unit_id is null then
          insert into public.units (company_id, code, name) values (v_company, 'PCS', 'Pieces') returning id into v_unit_id;
        end if;
      end if;
      insert into public.products (company_id, sku, barcode, name, description, category_id, brand_id, base_unit_id,
                                   min_stock, max_stock, default_warehouse_id)
      values (v_company, r.j ->> 'sku', r.j ->> 'barcode', r.j ->> 'name', r.j ->> 'description', v_cat_id, v_brand_id,
              v_unit_id, coalesce((r.j ->> 'min')::numeric, 0), (r.j ->> 'max')::numeric, v_wh)
      returning id into v_pid;
    else
      update public.products p set
        name        = r.j ->> 'name',
        barcode     = coalesce(r.j ->> 'barcode', p.barcode),
        description = coalesce(r.j ->> 'description', p.description),
        category_id = coalesce(v_cat_id, p.category_id),
        brand_id    = coalesce(v_brand_id, p.brand_id),
        min_stock   = coalesce((r.j ->> 'min')::numeric, p.min_stock),
        max_stock   = coalesce((r.j ->> 'max')::numeric, p.max_stock)
      where p.id = v_pid;
    end if;

    if r.j ->> 'po' is not null then
      insert into public.product_prices (company_id, product_id, channel, price)
      values (v_company, v_pid, 'offline', (r.j ->> 'po')::numeric)
      on conflict (product_id, channel) do update set price = excluded.price;
    end if;
    if r.j ->> 'ps' is not null then
      insert into public.product_prices (company_id, product_id, channel, price)
      values (v_company, v_pid, 'shopee', (r.j ->> 'ps')::numeric)
      on conflict (product_id, channel) do update set price = excluded.price;
    end if;
    if r.j ->> 'pt' is not null then
      insert into public.product_prices (company_id, product_id, channel, price)
      values (v_company, v_pid, 'tokopedia', (r.j ->> 'pt')::numeric)
      on conflict (product_id, channel) do update set price = excluded.price;
    end if;
    if r.j ->> 'cost' is not null then
      insert into public.product_costs (company_id, product_id, cost_price)
      values (v_company, v_pid, (r.j ->> 'cost')::numeric)
      on conflict (product_id) do update set cost_price = excluded.cost_price;
    end if;
  end loop;

  return jsonb_build_object(
    'dry_run', false, 'applied', true, 'total', jsonb_array_length(p_rows),
    'inserted', v_ins, 'updated', v_upd, 'errors', '[]'::jsonb);
end;
$$;

revoke execute on function public.set_product_status(uuid, text, text)               from public, anon;
revoke execute on function public.update_product_prices(uuid, jsonb, numeric, text)  from public, anon;
revoke execute on function public.import_products(jsonb, boolean)                    from public, anon;
grant  execute on function public.set_product_status(uuid, text, text)               to authenticated;
grant  execute on function public.update_product_prices(uuid, jsonb, numeric, text)  to authenticated;
grant  execute on function public.import_products(jsonb, boolean)                    to authenticated;
