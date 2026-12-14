-- =============================================================================
-- Migration 0015 — Manajemen Stok (Tahap 2 aplikasi)
--
-- Prinsip desain:
--  * Stok HANYA lahir dari dokumen stok (saldo awal, masuk, keluar, penyesuaian,
--    opname). Setiap dokumen menulis baris ke stock_ledger (buku besar stok) yang
--    tidak dapat diubah/dihapus. stock_balances hanya cache saldo terkini yang
--    ditulis oleh fungsi posting (tidak pernah oleh klien).
--  * HPP memakai rata-rata bergerak (moving average) per produk per gudang. Sumber
--    kebenaran nilai persediaan = total_value; HPP/unit = total_value / qty.
--  * Semua angka biaya dipisah ke tabel *_costs agar dapat dilindungi izin
--    inventory.view_cost (RLS tidak bisa menyembunyikan kolom), sama seperti
--    product_costs di migrasi 0009.
--  * Semua kuantitas disimpan dalam SATUAN DASAR produk. Satuan yang dipilih pengguna
--    dan faktornya dicatat di baris dokumen untuk jejak.
--  * Stok tidak boleh negatif. Koreksi dilakukan dengan dokumen penyesuaian/opname,
--    bukan dengan mengedit atau menghapus riwayat.
--  * Klien hanya SELECT. Semua penulisan lewat fungsi SECURITY DEFINER yang memeriksa
--    izin, perusahaan, dan data masukan sendiri.
-- =============================================================================

-- ------------------------------------------------------- prefix nomor dokumen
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
    when 'stock_in'           then 'SM'
    when 'stock_out'          then 'SK'
    when 'stock_opening'      then 'SA'
    when 'cash_in'            then 'KM'
    when 'cash_out'           then 'KK'
    when 'cash_transfer'      then 'TRK'
    when 'journal'            then 'JV'
    when 'customer'           then 'CUS'
    when 'supplier'           then 'SUP'
    else upper(left(regexp_replace(p_doc_type, '[^a-z0-9]', '', 'g'), 6))
  end
$$;

-- ----------------------------------------------------------- dokumen stok
create table public.stock_documents (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete restrict,
  doc_number    text not null,
  doc_type      text not null check (doc_type in ('opening', 'receipt', 'issue', 'adjustment', 'stocktake')),
  warehouse_id  uuid not null,
  doc_date      date not null,
  reason        text,
  notes         text,
  stocktake_id  uuid,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, doc_number),
  foreign key (company_id, warehouse_id) references public.warehouses(company_id, id) on delete restrict
);
create index stock_documents_list_idx on public.stock_documents (company_id, doc_date desc, created_at desc);
create index stock_documents_type_idx on public.stock_documents (company_id, doc_type);

create table public.stock_document_lines (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null,
  document_id  uuid not null,
  line_no      int  not null check (line_no > 0),
  product_id   uuid not null,
  unit_id      uuid not null,
  quantity     numeric(18,4) not null check (quantity <> 0),   -- sesuai input (satuan dipilih)
  factor       numeric(18,4) not null check (factor > 0),       -- ke satuan dasar
  qty_base     numeric(18,4) not null check (qty_base <> 0),    -- efek ke stok (bertanda)
  note         text,
  unique (company_id, id),
  unique (document_id, line_no),
  foreign key (company_id, document_id) references public.stock_documents(company_id, id) on delete restrict,
  foreign key (company_id, product_id)  references public.products(company_id, id)         on delete restrict,
  foreign key (company_id, unit_id)     references public.units(company_id, id)            on delete restrict
);
create index stock_document_lines_product_idx on public.stock_document_lines (company_id, product_id);

-- Biaya per satuan DASAR yang dipakai pada baris (dilindungi inventory.view_cost).
create table public.stock_line_costs (
  line_id     uuid primary key references public.stock_document_lines(id) on delete restrict,
  company_id  uuid not null,
  unit_cost   numeric(18,4) not null check (unit_cost >= 0)
);

-- ------------------------------------------------------------------ saldo
create table public.stock_balances (
  company_id    uuid not null,
  warehouse_id  uuid not null,
  product_id    uuid not null,
  qty           numeric(18,4) not null default 0 check (qty >= 0),
  updated_at    timestamptz not null default now(),
  primary key (warehouse_id, product_id),
  foreign key (company_id, warehouse_id) references public.warehouses(company_id, id) on delete restrict,
  foreign key (company_id, product_id)   references public.products(company_id, id)   on delete restrict
);
create index stock_balances_product_idx on public.stock_balances (company_id, product_id);

create table public.stock_balance_costs (
  company_id    uuid not null,
  warehouse_id  uuid not null,
  product_id    uuid not null,
  total_value   numeric(18,4) not null default 0 check (total_value >= 0),
  primary key (warehouse_id, product_id),
  foreign key (warehouse_id, product_id) references public.stock_balances(warehouse_id, product_id) on delete restrict
);

-- ------------------------------------------------------------ buku besar stok
create table public.stock_ledger (
  id             bigint generated always as identity primary key,
  company_id     uuid not null,
  warehouse_id   uuid not null,
  product_id     uuid not null,
  document_id    uuid not null,
  line_id        uuid not null,
  movement_type  text not null check (movement_type in (
                   'opening', 'receipt', 'issue', 'adjustment', 'stocktake',
                   'transfer_in', 'transfer_out', 'sale', 'sales_return', 'purchase', 'purchase_return')),
  movement_date  date not null,
  qty_change     numeric(18,4) not null check (qty_change <> 0),
  balance_qty    numeric(18,4) not null check (balance_qty >= 0),
  created_by     uuid,
  created_at     timestamptz not null default now(),
  foreign key (company_id, warehouse_id) references public.warehouses(company_id, id) on delete restrict,
  foreign key (company_id, product_id)   references public.products(company_id, id)   on delete restrict,
  foreign key (company_id, document_id)  references public.stock_documents(company_id, id) on delete restrict
);
create index stock_ledger_card_idx on public.stock_ledger (company_id, product_id, warehouse_id, id desc);
create index stock_ledger_date_idx on public.stock_ledger (company_id, movement_date desc, id desc);
create index stock_ledger_doc_idx  on public.stock_ledger (document_id);
create trigger trg_stock_ledger_immutable before update or delete on public.stock_ledger
  for each row execute function app.block_mutation();

create table public.stock_ledger_costs (
  ledger_id      bigint primary key references public.stock_ledger(id) on delete restrict,
  company_id     uuid not null,
  unit_cost      numeric(18,4) not null check (unit_cost >= 0),
  value_change   numeric(18,4) not null,
  balance_value  numeric(18,4) not null check (balance_value >= 0)
);
create trigger trg_stock_ledger_costs_immutable before update or delete on public.stock_ledger_costs
  for each row execute function app.block_mutation();

create trigger trg_stock_documents_immutable before update or delete on public.stock_documents
  for each row execute function app.block_mutation();
create trigger trg_stock_document_lines_immutable before update or delete on public.stock_document_lines
  for each row execute function app.block_mutation();
create trigger trg_stock_line_costs_immutable before update or delete on public.stock_line_costs
  for each row execute function app.block_mutation();

-- ------------------------------------------------------------- stock opname
create table public.stocktakes (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete restrict,
  doc_number    text not null,
  warehouse_id  uuid not null,
  status        text not null default 'draft' check (status in ('draft', 'posted', 'cancelled')),
  notes         text,
  document_id   uuid,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  posted_by     uuid,
  posted_at     timestamptz,
  unique (company_id, id),
  unique (company_id, doc_number),
  foreign key (company_id, warehouse_id) references public.warehouses(company_id, id) on delete restrict
);
create index stocktakes_list_idx on public.stocktakes (company_id, created_at desc);

create table public.stocktake_lines (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null,
  stocktake_id   uuid not null,
  product_id     uuid not null,
  system_qty     numeric(18,4) not null default 0,         -- cuplikan saat sesi dibuat
  counted_qty    numeric(18,4) check (counted_qty is null or counted_qty >= 0),
  note           text,
  counted_by     uuid,
  counted_at     timestamptz,
  balance_at_post numeric(18,4),                           -- saldo sebenarnya saat diposting
  diff_qty       numeric(18,4),                            -- counted - balance_at_post
  unique (stocktake_id, product_id),
  foreign key (company_id, stocktake_id) references public.stocktakes(company_id, id) on delete cascade,
  foreign key (company_id, product_id)   references public.products(company_id, id)   on delete restrict
);
create index stocktake_lines_product_idx on public.stocktake_lines (company_id, product_id);

alter table public.stock_documents
  add constraint stock_documents_stocktake_fk
  foreign key (company_id, stocktake_id) references public.stocktakes(company_id, id) on delete restrict;
alter table public.stocktakes
  add constraint stocktakes_document_fk
  foreign key (company_id, document_id) references public.stock_documents(company_id, id) on delete restrict;

-- Jejak audit untuk dokumen & opname (buku besar sudah tidak dapat diubah).
create trigger trg_audit after insert on public.stock_documents
  for each row execute function app.audit_trigger();
create trigger trg_audit after insert or update or delete on public.stocktakes
  for each row execute function app.audit_trigger();

-- ------------------------------------------------------------------ RLS
alter table public.stock_documents      enable row level security;
alter table public.stock_document_lines enable row level security;
alter table public.stock_line_costs     enable row level security;
alter table public.stock_balances       enable row level security;
alter table public.stock_balance_costs  enable row level security;
alter table public.stock_ledger         enable row level security;
alter table public.stock_ledger_costs   enable row level security;
alter table public.stocktakes           enable row level security;
alter table public.stocktake_lines      enable row level security;

create policy stock_documents_select on public.stock_documents for select to authenticated
  using (company_id = app.current_company_id()
         and (app.has_permission('inventory.view') or app.has_permission('stocktake.view')));
create policy stock_document_lines_select on public.stock_document_lines for select to authenticated
  using (company_id = app.current_company_id()
         and (app.has_permission('inventory.view') or app.has_permission('stocktake.view')));
create policy stock_line_costs_select on public.stock_line_costs for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('inventory.view_cost'));
create policy stock_balances_select on public.stock_balances for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('inventory.view'));
create policy stock_balance_costs_select on public.stock_balance_costs for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('inventory.view_cost'));
create policy stock_ledger_select on public.stock_ledger for select to authenticated
  using (company_id = app.current_company_id()
         and (app.has_permission('inventory.stockcard') or app.has_permission('inventory.view')));
create policy stock_ledger_costs_select on public.stock_ledger_costs for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('inventory.view_cost'));
create policy stocktakes_select on public.stocktakes for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('stocktake.view'));
create policy stocktake_lines_select on public.stocktake_lines for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('stocktake.view'));

-- Klien hanya membaca; tulis lewat fungsi di bawah.
revoke all on public.stock_documents, public.stock_document_lines, public.stock_line_costs,
              public.stock_balances, public.stock_balance_costs, public.stock_ledger,
              public.stock_ledger_costs, public.stocktakes, public.stocktake_lines
  from authenticated, anon;
grant select on public.stock_documents, public.stock_document_lines, public.stock_line_costs,
                public.stock_balances, public.stock_balance_costs, public.stock_ledger,
                public.stock_ledger_costs, public.stocktakes, public.stocktake_lines
  to authenticated;
grant all on public.stock_documents, public.stock_document_lines, public.stock_line_costs,
             public.stock_balances, public.stock_balance_costs, public.stock_ledger,
             public.stock_ledger_costs, public.stocktakes, public.stocktake_lines
  to service_role;

-- ======================================================== fungsi inti posting
-- Menerapkan SATU pergerakan ke saldo + buku besar. Mengunci baris saldo (FOR UPDATE)
-- sehingga dua transaksi bersamaan pada produk yang sama diproses berurutan.
-- Mengembalikan biaya per satuan dasar yang dipakai.
create or replace function app.stock_apply(
  p_company    uuid,
  p_user       uuid,
  p_warehouse  uuid,
  p_product    uuid,
  p_doc        uuid,
  p_line       uuid,
  p_type       text,
  p_date       date,
  p_qty        numeric,        -- bertanda, satuan dasar
  p_unit_cost  numeric         -- hanya dipakai bila p_qty > 0 (null = pakai HPP berjalan)
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qty       numeric;
  v_val       numeric;
  v_cost      numeric;
  v_delta     numeric;
  v_new_qty   numeric;
  v_new_val   numeric;
  v_ledger    bigint;
  v_name      text;
begin
  insert into public.stock_balances (company_id, warehouse_id, product_id, qty)
  values (p_company, p_warehouse, p_product, 0)
  on conflict (warehouse_id, product_id) do nothing;
  insert into public.stock_balance_costs (company_id, warehouse_id, product_id, total_value)
  values (p_company, p_warehouse, p_product, 0)
  on conflict (warehouse_id, product_id) do nothing;

  select b.qty, c.total_value into v_qty, v_val
  from public.stock_balances b
  join public.stock_balance_costs c
    on c.warehouse_id = b.warehouse_id and c.product_id = b.product_id
  where b.warehouse_id = p_warehouse and b.product_id = p_product
  for update of b, c;

  if p_qty > 0 then
    v_cost := coalesce(
      p_unit_cost,
      case when v_qty > 0 then v_val / v_qty end,
      (select pc.cost_price from public.product_costs pc where pc.product_id = p_product),
      0);
    v_delta := round(p_qty * v_cost, 4);
  else
    if v_qty + p_qty < 0 then
      select pr.name into v_name from public.products pr where pr.id = p_product;
      raise exception 'Stok "%" tidak cukup: tersedia %, dibutuhkan %',
        v_name, trim_scale(v_qty)::text, trim_scale(abs(p_qty))::text
        using errcode = '23514';
    end if;
    if v_qty + p_qty = 0 then
      v_delta := -v_val;
    else
      v_delta := -round(abs(p_qty) * v_val / v_qty, 4);
    end if;
    v_cost := abs(v_delta) / abs(p_qty);
  end if;

  v_new_qty := v_qty + p_qty;
  v_new_val := case when v_new_qty = 0 then 0 else v_val + v_delta end;
  if v_new_val < 0 then v_new_val := 0; end if;

  insert into public.stock_ledger (company_id, warehouse_id, product_id, document_id, line_id,
                                   movement_type, movement_date, qty_change, balance_qty, created_by)
  values (p_company, p_warehouse, p_product, p_doc, p_line, p_type, p_date, p_qty, v_new_qty, p_user)
  returning id into v_ledger;

  insert into public.stock_ledger_costs (ledger_id, company_id, unit_cost, value_change, balance_value)
  values (v_ledger, p_company, round(v_cost, 4), v_new_val - v_val, v_new_val);

  update public.stock_balances
     set qty = v_new_qty, updated_at = now()
   where warehouse_id = p_warehouse and product_id = p_product;
  update public.stock_balance_costs
     set total_value = v_new_val
   where warehouse_id = p_warehouse and product_id = p_product;

  return round(v_cost, 4);
end;
$$;
revoke all on function app.stock_apply(uuid, uuid, uuid, uuid, uuid, uuid, text, date, numeric, numeric)
  from public, anon, authenticated;

-- Membuat satu dokumen stok lengkap (header + baris + biaya + buku besar).
-- Dipakai fungsi publik di bawah; pemeriksaan izin dilakukan pemanggil.
create or replace function app.post_stock_doc(
  p_company    uuid,
  p_user       uuid,
  p_type       text,
  p_warehouse  uuid,
  p_date       date,
  p_reason     text,
  p_notes      text,
  p_lines      jsonb,
  p_stocktake  uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc      uuid := gen_random_uuid();
  v_number   text;
  v_today    date := (now() at time zone 'Asia/Jakarta')::date;
  r          record;
  e          record;
  v_prod     record;
  v_unit     uuid;
  v_factor   numeric;
  v_qty      numeric;
  v_base     numeric;
  v_cost_in  numeric;
  v_raw      text;
  v_line     uuid;
  v_cost     numeric;
  v_seen     uuid[] := '{}';
  v_count    int := 0;
begin
  if p_type not in ('opening', 'receipt', 'issue', 'adjustment', 'stocktake') then
    raise exception 'Jenis dokumen stok tidak dikenal' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Daftar barang tidak boleh kosong' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 500 then
    raise exception 'Maksimal 500 baris per dokumen' using errcode = '22023';
  end if;
  if p_date > v_today then
    raise exception 'Tanggal dokumen tidak boleh di masa depan' using errcode = '22023';
  end if;
  if not exists (select 1 from public.warehouses w
                 where w.id = p_warehouse and w.company_id = p_company and w.is_active) then
    raise exception 'Gudang tidak ditemukan atau tidak aktif' using errcode = '22023';
  end if;
  if p_type in ('issue', 'adjustment') and (p_reason is null or btrim(p_reason) = '') then
    raise exception 'Alasan wajib diisi' using errcode = '22023';
  end if;

  v_number := app.next_doc_number(
    p_company,
    case p_type when 'opening' then 'stock_opening' when 'receipt' then 'stock_in'
                when 'issue' then 'stock_out' when 'adjustment' then 'stock_adjustment'
                else 'stock_adjustment' end,
    p_date);

  insert into public.stock_documents (id, company_id, doc_number, doc_type, warehouse_id, doc_date,
                                      reason, notes, stocktake_id, created_by)
  values (v_doc, p_company, v_number, p_type, p_warehouse, p_date,
          nullif(btrim(coalesce(p_reason, '')), ''), nullif(btrim(coalesce(p_notes, '')), ''),
          p_stocktake, p_user);

  -- Tahap 1: validasi & simpan baris sesuai urutan input.
  for e in select x.value as elem, x.ordinality::int as n
           from jsonb_array_elements(p_lines) with ordinality as x loop
    if jsonb_typeof(e.elem) <> 'object' then
      raise exception 'Baris % tidak valid', e.n using errcode = '22023';
    end if;

    begin
      select p.id, p.name, p.status, p.base_unit_id into v_prod
      from public.products p
      where p.id = (e.elem ->> 'product_id')::uuid and p.company_id = p_company;
    exception when invalid_text_representation then
      raise exception 'Baris %: produk tidak valid', e.n using errcode = '22023';
    end;
    if v_prod.id is null then
      raise exception 'Baris %: produk tidak ditemukan', e.n using errcode = '22023';
    end if;
    if v_prod.status <> 'active' and p_type in ('opening', 'receipt') then
      raise exception 'Baris %: produk "%" diarsipkan', e.n, v_prod.name using errcode = '22023';
    end if;

    v_qty := app.try_numeric(e.elem ->> 'quantity');
    if v_qty is null or v_qty = 0 or abs(v_qty) > 1000000000 then
      raise exception 'Baris % (%): jumlah tidak valid', e.n, v_prod.name using errcode = '22023';
    end if;
    if p_type in ('opening', 'receipt', 'issue') and v_qty < 0 then
      raise exception 'Baris % (%): jumlah harus lebih dari 0', e.n, v_prod.name using errcode = '22023';
    end if;

    v_raw := nullif(btrim(coalesce(e.elem ->> 'unit_id', '')), '');
    begin
      v_unit := coalesce(v_raw::uuid, v_prod.base_unit_id);
    exception when invalid_text_representation then
      raise exception 'Baris %: satuan tidak valid', e.n using errcode = '22023';
    end;
    if v_unit = v_prod.base_unit_id then
      v_factor := 1;
    else
      select pu.factor_to_base into v_factor
      from public.product_units pu
      where pu.product_id = v_prod.id and pu.unit_id = v_unit and pu.company_id = p_company;
      if v_factor is null then
        raise exception 'Baris % (%): satuan tidak terdaftar untuk produk ini', e.n, v_prod.name
          using errcode = '22023';
      end if;
    end if;

    v_base := round(v_qty * v_factor, 4);
    if v_base = 0 then
      raise exception 'Baris % (%): jumlah terlalu kecil', e.n, v_prod.name using errcode = '22023';
    end if;
    if p_type = 'issue' then v_base := -v_base; end if;

    if p_type = 'opening' then
      if v_prod.id = any (v_seen) then
        raise exception 'Produk "%" muncul dua kali pada saldo awal', v_prod.name using errcode = '22023';
      end if;
      v_seen := v_seen || v_prod.id;
      if exists (select 1 from public.stock_ledger l
                 where l.warehouse_id = p_warehouse and l.product_id = v_prod.id) then
        raise exception 'Produk "%" sudah memiliki riwayat stok di gudang ini; gunakan penyesuaian/opname',
          v_prod.name using errcode = '23514';
      end if;
    end if;

    v_raw := nullif(btrim(coalesce(e.elem ->> 'unit_cost', '')), '');
    if v_raw is not null then
      v_cost_in := app.try_numeric(v_raw);
      if v_cost_in is null or v_cost_in < 0 then
        raise exception 'Baris % (%): harga modal tidak valid', e.n, v_prod.name using errcode = '22023';
      end if;
    end if;

    insert into public.stock_document_lines (company_id, document_id, line_no, product_id, unit_id,
                                             quantity, factor, qty_base, note)
    values (p_company, v_doc, e.n, v_prod.id, v_unit,
            case when p_type = 'issue' then -v_qty else v_qty end, v_factor, v_base,
            nullif(btrim(coalesce(e.elem ->> 'note', '')), ''));
    v_count := v_count + 1;
    v_cost_in := null;
  end loop;

  -- Tahap 2: terapkan ke buku besar dengan urutan produk tetap (cegah deadlock).
  for r in select l.id, l.line_no, l.product_id, l.qty_base, l.factor
           from public.stock_document_lines l
           where l.document_id = v_doc
           order by l.product_id, l.line_no loop
    v_cost_in := null;
    if r.qty_base > 0 then
      v_raw := nullif(btrim(coalesce(p_lines -> (r.line_no - 1) ->> 'unit_cost', '')), '');
      if v_raw is not null then
        v_cost_in := app.try_numeric(v_raw) / r.factor;   -- biaya per satuan dasar
      end if;
    end if;

    v_cost := app.stock_apply(p_company, p_user, p_warehouse, r.product_id, v_doc, r.id,
                              p_type, p_date, r.qty_base, v_cost_in);
    insert into public.stock_line_costs (line_id, company_id, unit_cost)
    values (r.id, p_company, v_cost);
  end loop;

  return jsonb_build_object('document_id', v_doc, 'doc_number', v_number, 'line_count', v_count);
end;
$$;
revoke all on function app.post_stock_doc(uuid, uuid, text, uuid, date, text, text, jsonb, uuid)
  from public, anon, authenticated;

-- ============================================================== API publik
-- p_type   : opening | receipt | issue | adjustment
-- p_lines  : [{"product_id": uuid, "unit_id": uuid?, "quantity": n, "unit_cost": n?, "note": text?}]
--            - opening/receipt/issue: quantity > 0 (issue otomatis mengurangi)
--            - adjustment: quantity bertanda (+ menambah, - mengurangi)
--            - unit_cost = harga per satuan yang dipilih (hanya untuk penambahan; kosong = HPP berjalan,
--              atau harga modal acuan produk bila belum ada stok)
create or replace function public.post_stock_document(
  p_type             text,
  p_warehouse_id     uuid,
  p_lines            jsonb,
  p_doc_date         date default null,
  p_reason           text default null,
  p_notes            text default null,
  p_idempotency_key  text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_user    uuid := auth.uid();
  v_perm    text;
  v_date    date := coalesce(p_doc_date, (now() at time zone 'Asia/Jakarta')::date);
  v_hash    text;
  v_idem    record;
  v_result  jsonb;
begin
  if v_company is null then
    raise exception 'Sesi tidak valid' using errcode = '42501';
  end if;
  v_perm := case p_type
    when 'opening'    then 'inventory.receive'
    when 'receipt'    then 'inventory.receive'
    when 'issue'      then 'inventory.adjust'
    when 'adjustment' then 'inventory.adjust'
    else null end;
  if v_perm is null then
    raise exception 'Jenis dokumen stok tidak dikenal' using errcode = '22023';
  end if;
  if not app.has_permission(v_perm) then
    raise exception 'Anda tidak berwenang membuat dokumen stok ini' using errcode = '42501';
  end if;

  if p_idempotency_key is not null then
    v_hash := md5(concat_ws('|', p_type, p_warehouse_id::text, v_date::text,
                            coalesce(p_reason, ''), coalesce(p_notes, ''), p_lines::text));
    select * into v_idem
    from app.idempotency_begin(v_company, 'stock_document', p_idempotency_key, v_hash);
    if not v_idem.is_new then
      return v_idem.response;
    end if;
  end if;

  v_result := app.post_stock_doc(v_company, v_user, p_type, p_warehouse_id, v_date,
                                 p_reason, p_notes, p_lines, null);

  if p_idempotency_key is not null then
    perform app.idempotency_complete(v_company, 'stock_document', p_idempotency_key, v_result);
  end if;
  return v_result;
end;
$$;
revoke all on function public.post_stock_document(text, uuid, jsonb, date, text, text, text) from public, anon;
grant execute on function public.post_stock_document(text, uuid, jsonb, date, text, text, text) to authenticated;

-- ---------------------------------------------------------------- opname
-- Membuat sesi opname; mencuplik semua produk aktif (opsional: satu kategori + turunannya).
create or replace function public.create_stocktake(
  p_warehouse_id uuid,
  p_category_id  uuid default null,
  p_notes        text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_id      uuid := gen_random_uuid();
  v_n       int;
begin
  if v_company is null or not app.has_permission('stocktake.create') then
    raise exception 'Anda tidak berwenang membuat sesi opname' using errcode = '42501';
  end if;
  if not exists (select 1 from public.warehouses w
                 where w.id = p_warehouse_id and w.company_id = v_company and w.is_active) then
    raise exception 'Gudang tidak ditemukan atau tidak aktif' using errcode = '22023';
  end if;
  if p_category_id is not null and not exists (
       select 1 from public.categories c where c.id = p_category_id and c.company_id = v_company) then
    raise exception 'Kategori tidak ditemukan' using errcode = '22023';
  end if;

  insert into public.stocktakes (id, company_id, doc_number, warehouse_id, notes, created_by)
  values (v_id, v_company, app.next_doc_number(v_company, 'stocktake'), p_warehouse_id,
          nullif(btrim(coalesce(p_notes, '')), ''), auth.uid());

  insert into public.stocktake_lines (company_id, stocktake_id, product_id, system_qty)
  select v_company, v_id, p.id, coalesce(b.qty, 0)
  from public.products p
  left join public.stock_balances b
         on b.product_id = p.id and b.warehouse_id = p_warehouse_id
  where p.company_id = v_company and p.status = 'active'
    and (p_category_id is null or p.category_id in (
          with recursive sub as (
            select c.id from public.categories c where c.id = p_category_id
            union all
            select c.id from public.categories c join sub on c.parent_id = sub.id
          ) select id from sub));

  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'Tidak ada produk aktif yang cocok untuk diopname' using errcode = '22023';
  end if;
  return v_id;
end;
$$;
revoke all on function public.create_stocktake(uuid, uuid, text) from public, anon;
grant execute on function public.create_stocktake(uuid, uuid, text) to authenticated;

-- p_counts: [{"product_id": uuid, "counted_qty": n | null, "note": text?}] (satuan dasar)
create or replace function public.save_stocktake_counts(
  p_stocktake_id uuid,
  p_counts       jsonb
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_status  text;
  e         record;
  v_pid     uuid;
  v_qty     numeric;
  v_raw     text;
  v_updated int := 0;
  v_n       int;
begin
  if v_company is null or not app.has_permission('stocktake.count') then
    raise exception 'Anda tidak berwenang menginput hitung fisik' using errcode = '42501';
  end if;
  select s.status into v_status from public.stocktakes s
  where s.id = p_stocktake_id and s.company_id = v_company for update;
  if v_status is null then
    raise exception 'Sesi opname tidak ditemukan' using errcode = '22023';
  end if;
  if v_status <> 'draft' then
    raise exception 'Sesi opname sudah ditutup' using errcode = '23514';
  end if;
  if p_counts is null or jsonb_typeof(p_counts) <> 'array' then
    raise exception 'Data hitung tidak valid' using errcode = '22023';
  end if;
  if jsonb_array_length(p_counts) > 5000 then
    raise exception 'Terlalu banyak baris sekaligus' using errcode = '22023';
  end if;

  for e in select x.value as elem, x.ordinality::int as n
           from jsonb_array_elements(p_counts) with ordinality as x loop
    begin
      v_pid := (e.elem ->> 'product_id')::uuid;
    exception when others then
      raise exception 'Baris %: produk tidak valid', e.n using errcode = '22023';
    end;
    v_raw := nullif(btrim(coalesce(e.elem ->> 'counted_qty', '')), '');
    if v_raw is null then
      v_qty := null;
    else
      v_qty := app.try_numeric(v_raw);
      if v_qty is null or v_qty < 0 or v_qty > 1000000000 then
        raise exception 'Baris %: jumlah hitung tidak valid', e.n using errcode = '22023';
      end if;
    end if;

    update public.stocktake_lines l
       set counted_qty = v_qty,
           note        = nullif(btrim(coalesce(e.elem ->> 'note', '')), ''),
           counted_by  = case when v_qty is null then null else auth.uid() end,
           counted_at  = case when v_qty is null then null else now() end
     where l.stocktake_id = p_stocktake_id and l.product_id = v_pid and l.company_id = v_company;
    get diagnostics v_n = row_count;
    v_updated := v_updated + v_n;
  end loop;
  return v_updated;
end;
$$;
revoke all on function public.save_stocktake_counts(uuid, jsonb) from public, anon;
grant execute on function public.save_stocktake_counts(uuid, jsonb) to authenticated;

create or replace function public.cancel_stocktake(p_stocktake_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_company uuid := app.current_company_id();
begin
  if v_company is null or not app.has_permission('stocktake.create') then
    raise exception 'Anda tidak berwenang membatalkan sesi opname' using errcode = '42501';
  end if;
  update public.stocktakes
     set status = 'cancelled'
   where id = p_stocktake_id and company_id = v_company and status = 'draft';
  if not found then
    raise exception 'Sesi opname tidak ditemukan atau sudah ditutup' using errcode = '23514';
  end if;
end;
$$;
revoke all on function public.cancel_stocktake(uuid) from public, anon;
grant execute on function public.cancel_stocktake(uuid) to authenticated;

-- Memposting opname: selisih = hitung fisik − saldo SAAT INI (bukan cuplikan), sehingga
-- transaksi yang terjadi selama menghitung tetap benar. Produk yang belum dihitung dilewati.
create or replace function public.post_stocktake(
  p_stocktake_id uuid,
  p_notes        text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_user    uuid := auth.uid();
  v_st      record;
  v_lines   jsonb;
  v_result  jsonb;
  v_counted int;
  v_changed int;
begin
  if v_company is null or not app.has_permission('stocktake.post') then
    raise exception 'Anda tidak berwenang memposting opname' using errcode = '42501';
  end if;

  select s.* into v_st from public.stocktakes s
  where s.id = p_stocktake_id and s.company_id = v_company for update;
  if v_st.id is null then
    raise exception 'Sesi opname tidak ditemukan' using errcode = '22023';
  end if;
  if v_st.status <> 'draft' then
    raise exception 'Sesi opname sudah ditutup' using errcode = '23514';
  end if;

  select count(*) into v_counted from public.stocktake_lines l
  where l.stocktake_id = p_stocktake_id and l.counted_qty is not null;
  if v_counted = 0 then
    raise exception 'Belum ada barang yang dihitung' using errcode = '22023';
  end if;

  -- Kunci saldo yang terlibat lalu catat selisihnya.
  update public.stocktake_lines l
     set balance_at_post = coalesce(b.qty, 0),
         diff_qty        = l.counted_qty - coalesce(b.qty, 0)
    from (select l2.id, (select bb.qty from public.stock_balances bb
                         where bb.warehouse_id = v_st.warehouse_id and bb.product_id = l2.product_id
                         for update) as qty
          from public.stocktake_lines l2
          where l2.stocktake_id = p_stocktake_id and l2.counted_qty is not null) b
   where l.id = b.id;

  select jsonb_agg(jsonb_build_object('product_id', l.product_id, 'quantity', l.diff_qty,
                                      'note', l.note) order by l.product_id)
    into v_lines
  from public.stocktake_lines l
  where l.stocktake_id = p_stocktake_id and l.counted_qty is not null and l.diff_qty <> 0;

  v_changed := coalesce(jsonb_array_length(v_lines), 0);
  if v_changed > 0 then
    v_result := app.post_stock_doc(v_company, v_user, 'stocktake', v_st.warehouse_id,
                                   (now() at time zone 'Asia/Jakarta')::date,
                                   'Stock opname ' || v_st.doc_number, p_notes, v_lines, p_stocktake_id);
  else
    v_result := jsonb_build_object('document_id', null, 'doc_number', null, 'line_count', 0);
  end if;

  update public.stocktakes
     set status      = 'posted',
         posted_by   = v_user,
         posted_at   = now(),
         document_id = nullif(v_result ->> 'document_id', '')::uuid
   where id = p_stocktake_id;

  return v_result || jsonb_build_object('counted', v_counted, 'adjusted', v_changed);
end;
$$;
revoke all on function public.post_stocktake(uuid, text) from public, anon;
grant execute on function public.post_stocktake(uuid, text) to authenticated;

-- ============================================================== laporan stok
-- Daftar stok tersedia per produk (jumlah gudang digabung bila p_warehouse_id null).
-- SECURITY INVOKER: RLS tetap berlaku; nilai/HPP hanya terisi bila punya inventory.view_cost.
create or replace function public.stock_overview(
  p_warehouse_id uuid default null,
  p_search       text default null,
  p_filter       text default 'all',      -- all | low | out | in
  p_limit        int  default 50,
  p_offset       int  default 0
)
returns table (
  product_id   uuid,
  sku          text,
  name         text,
  barcode      text,
  unit_code    text,
  min_stock    numeric,
  qty          numeric,
  total_value  numeric,
  avg_cost     numeric,
  total_count  bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_cost    boolean := app.has_permission('inventory.view_cost');
  v_pat     text := null;
begin
  if v_company is null or not app.has_permission('inventory.view') then
    raise exception 'Anda tidak berwenang melihat stok' using errcode = '42501';
  end if;
  if p_filter not in ('all', 'low', 'out', 'in') then
    raise exception 'Filter tidak dikenal' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_search, '')), '') is not null then
    v_pat := '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  with agg as (
    select b.product_id,
           sum(b.qty) as qty,
           case when v_cost then sum(c.total_value) end as val
    from public.stock_balances b
    left join public.stock_balance_costs c
           on c.warehouse_id = b.warehouse_id and c.product_id = b.product_id
    where b.company_id = v_company
      and (p_warehouse_id is null or b.warehouse_id = p_warehouse_id)
    group by b.product_id
  ),
  base as (
    select p.id, p.sku, p.name, p.barcode, u.code as unit_code, p.min_stock,
           coalesce(a.qty, 0) as qty, a.val
    from public.products p
    join public.units u on u.id = p.base_unit_id
    left join agg a on a.product_id = p.id
    where p.company_id = v_company and p.status = 'active'
      and (v_pat is null or p.name ilike v_pat or p.sku ilike v_pat or p.barcode ilike v_pat)
  ),
  filtered as (
    select * from base r
    where case p_filter
            when 'low' then r.min_stock > 0 and r.qty <= r.min_stock
            when 'out' then r.qty = 0
            when 'in'  then r.qty > 0
            else true end
  )
  select f.id, f.sku, f.name, f.barcode, f.unit_code, f.min_stock, f.qty,
         case when v_cost then coalesce(f.val, 0) end,
         case when v_cost and f.qty > 0 then round(coalesce(f.val, 0) / f.qty, 4) end,
         count(*) over ()
  from filtered f
  order by f.name, f.id
  limit greatest(least(coalesce(p_limit, 50), 500), 1)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke all on function public.stock_overview(uuid, text, text, int, int) from public, anon;
grant execute on function public.stock_overview(uuid, text, text, int, int) to authenticated;

-- Ringkasan untuk dashboard.
create or replace function public.stock_summary(p_warehouse_id uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_cost    boolean := app.has_permission('inventory.view_cost');
  v_res     jsonb;
begin
  if v_company is null or not app.has_permission('inventory.view') then
    raise exception 'Anda tidak berwenang melihat stok' using errcode = '42501';
  end if;

  with agg as (
    select b.product_id, sum(b.qty) as qty, sum(c.total_value) as val
    from public.stock_balances b
    left join public.stock_balance_costs c
           on c.warehouse_id = b.warehouse_id and c.product_id = b.product_id
    where b.company_id = v_company
      and (p_warehouse_id is null or b.warehouse_id = p_warehouse_id)
    group by b.product_id
  ),
  prod as (
    select p.id, p.min_stock, coalesce(a.qty, 0) as qty, coalesce(a.val, 0) as val
    from public.products p
    left join agg a on a.product_id = p.id
    where p.company_id = v_company and p.status = 'active'
  )
  select jsonb_build_object(
           'product_count',   count(*),
           'in_stock_count',  count(*) filter (where qty > 0),
           'out_of_stock',    count(*) filter (where qty = 0),
           'low_stock',       count(*) filter (where min_stock > 0 and qty <= min_stock),
           'total_qty',       coalesce(sum(qty), 0),
           'total_value',     case when v_cost then coalesce(sum(val), 0) end)
    into v_res
  from prod;
  return v_res;
end;
$$;
revoke all on function public.stock_summary(uuid) from public, anon;
grant execute on function public.stock_summary(uuid) to authenticated;
