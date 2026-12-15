-- =============================================================================
-- Migration 0016 — Pembelian Barang (Tahap 3 aplikasi)
--
-- Alur: faktur pembelian diposting langsung = barang diterima di gudang (stok &
-- HPP bertambah lewat mesin stok 0015). Pembayaran tunai atau kredit (jatuh tempo,
-- uang muka, cicilan). Koreksi lewat RETUR terhadap faktur asli, bukan edit/hapus.
--
-- Prinsip:
--  * Semua penulisan lewat fungsi SECURITY DEFINER yang memeriksa izin & masukan.
--    Klien hanya SELECT.
--  * Diskon header dan biaya lain (ongkir) dibagi ke tiap baris sebanding nilai baris
--    (landed cost) sehingga HPP mencerminkan biaya sebenarnya. Bagian pembulatan
--    dibebankan ke baris terbesar, jadi jumlah baris = total faktur persis (2 desimal).
--  * Nilai persediaan di buku besar stok = landed cost baris (bukan harga satuan
--    dibulatkan), sehingga jurnal akuntansi nanti seimbang dengan utang.
--  * Retur mengurangi stok pada nilai pembelian asli (landed cost baris asli), maksimal
--    sebanyak yang dibeli dikurangi yang sudah diretur, dan hanya bila stok tersedia.
--  * Sisa utang = total − retur − dibayar (kolom balance_due). Bisa negatif bila
--    faktur sudah lunas lalu diretur (supplier berutang ke kita).
-- =============================================================================

-- ------------------------------------------- perluasan mesin stok (dari 0015)
alter table public.stock_documents drop constraint stock_documents_doc_type_check;
alter table public.stock_documents add constraint stock_documents_doc_type_check
  check (doc_type in ('opening', 'receipt', 'issue', 'adjustment', 'stocktake', 'purchase', 'purchase_return'));
alter table public.stock_documents add column source_type text;
alter table public.stock_documents add column source_id uuid;
create index stock_documents_source_idx on public.stock_documents (source_type, source_id)
  where source_id is not null;

-- stock_apply: tambah p_total_value (nilai persis untuk baris ini; dipakai pembelian & retur).
drop function app.stock_apply(uuid, uuid, uuid, uuid, uuid, uuid, text, date, numeric, numeric);
create or replace function app.stock_apply(
  p_company      uuid,
  p_user         uuid,
  p_warehouse    uuid,
  p_product      uuid,
  p_doc          uuid,
  p_line         uuid,
  p_type         text,
  p_date         date,
  p_qty          numeric,          -- bertanda, satuan dasar
  p_unit_cost    numeric,          -- biaya per satuan dasar (penambahan); null = HPP berjalan
  p_total_value  numeric default null  -- nilai total baris; mengalahkan p_unit_cost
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
    if p_total_value is not null then
      v_delta := round(p_total_value, 4);
      v_cost  := v_delta / p_qty;
    else
      v_cost := coalesce(
        p_unit_cost,
        case when v_qty > 0 then v_val / v_qty end,
        (select pc.cost_price from public.product_costs pc where pc.product_id = p_product),
        0);
      v_delta := round(p_qty * v_cost, 4);
    end if;
  else
    if v_qty + p_qty < 0 then
      select pr.name into v_name from public.products pr where pr.id = p_product;
      raise exception 'Stok "%" tidak cukup: tersedia %, dibutuhkan %',
        v_name, trim_scale(v_qty)::text, trim_scale(abs(p_qty))::text
        using errcode = '23514';
    end if;
    if v_qty + p_qty = 0 then
      v_delta := -v_val;
    elsif p_total_value is not null then
      v_delta := -least(round(p_total_value, 4), v_val);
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
revoke all on function app.stock_apply(uuid, uuid, uuid, uuid, uuid, uuid, text, date, numeric, numeric, numeric)
  from public, anon, authenticated;

-- post_stock_doc: dukung jenis 'purchase' / 'purchase_return', nomor dokumen & sumber dari pemanggil,
-- dan "total_value" per baris.
drop function app.post_stock_doc(uuid, uuid, text, uuid, date, text, text, jsonb, uuid);
create or replace function app.post_stock_doc(
  p_company      uuid,
  p_user         uuid,
  p_type         text,
  p_warehouse    uuid,
  p_date         date,
  p_reason       text,
  p_notes        text,
  p_lines        jsonb,
  p_stocktake    uuid default null,
  p_doc_number   text default null,
  p_source_type  text default null,
  p_source_id    uuid default null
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
  v_total    numeric;
  v_raw      text;
  v_cost     numeric;
  v_seen     uuid[] := '{}';
  v_count    int := 0;
begin
  if p_type not in ('opening', 'receipt', 'issue', 'adjustment', 'stocktake', 'purchase', 'purchase_return') then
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

  v_number := coalesce(
    p_doc_number,
    app.next_doc_number(
      p_company,
      case p_type when 'opening' then 'stock_opening' when 'receipt' then 'stock_in'
                  when 'issue' then 'stock_out' else 'stock_adjustment' end,
      p_date));

  insert into public.stock_documents (id, company_id, doc_number, doc_type, warehouse_id, doc_date,
                                      reason, notes, stocktake_id, created_by, source_type, source_id)
  values (v_doc, p_company, v_number, p_type, p_warehouse, p_date,
          nullif(btrim(coalesce(p_reason, '')), ''), nullif(btrim(coalesce(p_notes, '')), ''),
          p_stocktake, p_user, p_source_type, p_source_id);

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
    if v_prod.status <> 'active' and p_type in ('opening', 'receipt', 'purchase') then
      raise exception 'Baris %: produk "%" diarsipkan', e.n, v_prod.name using errcode = '22023';
    end if;

    v_qty := app.try_numeric(e.elem ->> 'quantity');
    if v_qty is null or v_qty = 0 or abs(v_qty) > 1000000000 then
      raise exception 'Baris % (%): jumlah tidak valid', e.n, v_prod.name using errcode = '22023';
    end if;
    if p_type in ('opening', 'receipt', 'issue', 'purchase', 'purchase_return') and v_qty < 0 then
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
    if p_type in ('issue', 'purchase_return') then v_base := -v_base; end if;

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
    v_raw := nullif(btrim(coalesce(e.elem ->> 'total_value', '')), '');
    if v_raw is not null then
      v_total := app.try_numeric(v_raw);
      if v_total is null or v_total < 0 then
        raise exception 'Baris % (%): nilai tidak valid', e.n, v_prod.name using errcode = '22023';
      end if;
    end if;

    insert into public.stock_document_lines (company_id, document_id, line_no, product_id, unit_id,
                                             quantity, factor, qty_base, note)
    values (p_company, v_doc, e.n, v_prod.id, v_unit,
            case when p_type in ('issue', 'purchase_return') then -v_qty else v_qty end,
            v_factor, v_base,
            nullif(btrim(coalesce(e.elem ->> 'note', '')), ''));
    v_count := v_count + 1;
    v_cost_in := null;
    v_total := null;
  end loop;

  for r in select l.id, l.line_no, l.product_id, l.qty_base, l.factor
           from public.stock_document_lines l
           where l.document_id = v_doc
           order by l.product_id, l.line_no loop
    v_cost_in := null;
    v_total := null;
    if r.qty_base > 0 or p_type = 'purchase_return' then
      v_raw := nullif(btrim(coalesce(p_lines -> (r.line_no - 1) ->> 'total_value', '')), '');
      if v_raw is not null then
        v_total := app.try_numeric(v_raw);
      end if;
    end if;
    if r.qty_base > 0 and v_total is null then
      v_raw := nullif(btrim(coalesce(p_lines -> (r.line_no - 1) ->> 'unit_cost', '')), '');
      if v_raw is not null then
        v_cost_in := app.try_numeric(v_raw) / r.factor;
      end if;
    end if;

    v_cost := app.stock_apply(p_company, p_user, p_warehouse, r.product_id, v_doc, r.id,
                              p_type, p_date, r.qty_base, v_cost_in, v_total);
    insert into public.stock_line_costs (line_id, company_id, unit_cost)
    values (r.id, p_company, v_cost);
  end loop;

  return jsonb_build_object('document_id', v_doc, 'doc_number', v_number, 'line_count', v_count);
end;
$$;
revoke all on function app.post_stock_doc(uuid, uuid, text, uuid, date, text, text, jsonb, uuid, text, text, uuid)
  from public, anon, authenticated;

-- ------------------------------------------------------------------ tabel
create table public.purchases (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies(id) on delete restrict,
  doc_number           text not null,
  supplier_id          uuid not null,
  warehouse_id         uuid not null,
  purchase_date        date not null,
  due_date             date,
  supplier_invoice_no  text,
  payment_type         text not null check (payment_type in ('cash', 'credit')),
  status               text not null default 'posted' check (status in ('posted')),
  subtotal             numeric(18,2) not null check (subtotal >= 0),
  discount_amount      numeric(18,2) not null default 0 check (discount_amount >= 0),
  other_cost           numeric(18,2) not null default 0 check (other_cost >= 0),
  total                numeric(18,2) not null check (total >= 0),
  paid_amount          numeric(18,2) not null default 0 check (paid_amount >= 0),
  returned_amount      numeric(18,2) not null default 0 check (returned_amount >= 0),
  balance_due          numeric(18,2) generated always as (total - returned_amount - paid_amount) stored,
  stock_document_id    uuid,
  notes                text,
  created_by           uuid,
  created_at           timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, doc_number),
  check (due_date is null or due_date >= purchase_date),
  foreign key (company_id, supplier_id)       references public.suppliers(company_id, id)       on delete restrict,
  foreign key (company_id, warehouse_id)      references public.warehouses(company_id, id)      on delete restrict,
  foreign key (company_id, stock_document_id) references public.stock_documents(company_id, id) on delete restrict
);
create unique index purchases_supplier_invoice_uq
  on public.purchases (company_id, supplier_id, lower(supplier_invoice_no))
  where supplier_invoice_no is not null;
create index purchases_list_idx   on public.purchases (company_id, purchase_date desc, created_at desc);
create index purchases_supplier_idx on public.purchases (company_id, supplier_id);
create index purchases_open_idx   on public.purchases (company_id, due_date) where balance_due <> 0;

create table public.purchase_lines (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null,
  purchase_id        uuid not null,
  line_no            int  not null check (line_no > 0),
  product_id         uuid not null,
  unit_id            uuid not null,
  quantity           numeric(18,4) not null check (quantity > 0),
  factor             numeric(18,4) not null check (factor > 0),
  qty_base           numeric(18,4) not null check (qty_base > 0),
  unit_price         numeric(18,2) not null check (unit_price >= 0),
  discount_amount    numeric(18,2) not null default 0 check (discount_amount >= 0),
  line_total         numeric(18,2) not null check (line_total >= 0),   -- harga × jumlah − diskon baris
  landed_total       numeric(18,2) not null check (landed_total >= 0), -- + bagian diskon/biaya header
  returned_qty_base  numeric(18,4) not null default 0 check (returned_qty_base >= 0),
  returned_value     numeric(18,2) not null default 0 check (returned_value >= 0),
  note               text,
  unique (company_id, id),
  unique (purchase_id, line_no),
  check (returned_qty_base <= qty_base),
  check (returned_value <= landed_total),
  foreign key (company_id, purchase_id) references public.purchases(company_id, id) on delete restrict,
  foreign key (company_id, product_id)  references public.products(company_id, id)  on delete restrict,
  foreign key (company_id, unit_id)     references public.units(company_id, id)     on delete restrict
);
create index purchase_lines_product_idx on public.purchase_lines (company_id, product_id);

create table public.purchase_payments (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null,
  doc_number    text not null,
  purchase_id   uuid not null,
  supplier_id   uuid not null,
  amount        numeric(18,2) not null check (amount > 0),
  method        text not null check (method in ('cash', 'transfer', 'qris', 'other')),
  paid_date     date not null,
  reference     text,
  notes         text,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  voided_at     timestamptz,
  voided_by     uuid,
  void_reason   text,
  unique (company_id, id),
  unique (company_id, doc_number),
  check ((voided_at is null) = (void_reason is null)),
  foreign key (company_id, purchase_id) references public.purchases(company_id, id) on delete restrict,
  foreign key (company_id, supplier_id) references public.suppliers(company_id, id) on delete restrict
);
create index purchase_payments_purchase_idx on public.purchase_payments (purchase_id);

create table public.purchase_returns (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null,
  doc_number         text not null,
  purchase_id        uuid not null,
  supplier_id        uuid not null,
  warehouse_id       uuid not null,
  return_date        date not null,
  reason             text not null check (length(btrim(reason)) > 0),
  total_amount       numeric(18,2) not null check (total_amount >= 0),
  stock_document_id  uuid,
  notes              text,
  created_by         uuid,
  created_at         timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, doc_number),
  foreign key (company_id, purchase_id)       references public.purchases(company_id, id)       on delete restrict,
  foreign key (company_id, supplier_id)       references public.suppliers(company_id, id)       on delete restrict,
  foreign key (company_id, warehouse_id)      references public.warehouses(company_id, id)      on delete restrict,
  foreign key (company_id, stock_document_id) references public.stock_documents(company_id, id) on delete restrict
);
create index purchase_returns_purchase_idx on public.purchase_returns (purchase_id);

create table public.purchase_return_lines (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null,
  return_id         uuid not null,
  line_no           int  not null check (line_no > 0),
  purchase_line_id  uuid not null,
  product_id        uuid not null,
  unit_id           uuid not null,
  quantity          numeric(18,4) not null check (quantity > 0),
  qty_base          numeric(18,4) not null check (qty_base > 0),
  line_value        numeric(18,2) not null check (line_value >= 0),
  note              text,
  unique (return_id, line_no),
  unique (return_id, purchase_line_id),
  foreign key (company_id, return_id)        references public.purchase_returns(company_id, id) on delete restrict,
  foreign key (company_id, purchase_line_id) references public.purchase_lines(company_id, id)    on delete restrict,
  foreign key (company_id, product_id)       references public.products(company_id, id)          on delete restrict,
  foreign key (company_id, unit_id)          references public.units(company_id, id)             on delete restrict
);

create trigger trg_audit after insert or update on public.purchases
  for each row execute function app.audit_trigger();
create trigger trg_audit after insert or update on public.purchase_payments
  for each row execute function app.audit_trigger();
create trigger trg_audit after insert on public.purchase_returns
  for each row execute function app.audit_trigger();

-- ------------------------------------------------------------------ RLS
alter table public.purchases             enable row level security;
alter table public.purchase_lines        enable row level security;
alter table public.purchase_payments     enable row level security;
alter table public.purchase_returns      enable row level security;
alter table public.purchase_return_lines enable row level security;

create policy purchases_select on public.purchases for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('purchases.view'));
create policy purchase_lines_select on public.purchase_lines for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('purchases.view'));
create policy purchase_payments_select on public.purchase_payments for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('purchases.view'));
create policy purchase_returns_select on public.purchase_returns for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('purchases.view'));
create policy purchase_return_lines_select on public.purchase_return_lines for select to authenticated
  using (company_id = app.current_company_id() and app.has_permission('purchases.view'));

revoke all on public.purchases, public.purchase_lines, public.purchase_payments,
              public.purchase_returns, public.purchase_return_lines
  from authenticated, anon;
grant select on public.purchases, public.purchase_lines, public.purchase_payments,
                public.purchase_returns, public.purchase_return_lines
  to authenticated;
grant all on public.purchases, public.purchase_lines, public.purchase_payments,
             public.purchase_returns, public.purchase_return_lines
  to service_role;

-- ======================================================== fungsi: faktur beli
-- p_lines: [{"product_id", "unit_id"?, "quantity", "unit_price", "discount"?, "note"?}]
--   unit_price = harga per satuan yang dipilih; discount = potongan nominal untuk baris itu.
-- p_payment_type: 'cash' (dibayar penuh saat itu) | 'credit' (p_paid_amount = uang muka, boleh 0).
create or replace function public.post_purchase(
  p_supplier_id          uuid,
  p_warehouse_id         uuid,
  p_lines                jsonb,
  p_purchase_date        date default null,
  p_payment_type         text default 'cash',
  p_due_date             date default null,
  p_supplier_invoice_no  text default null,
  p_discount             numeric default 0,
  p_other_cost           numeric default 0,
  p_paid_amount          numeric default null,
  p_payment_method       text default null,
  p_notes                text default null,
  p_idempotency_key      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company   uuid := app.current_company_id();
  v_user      uuid := auth.uid();
  v_today     date := (now() at time zone 'Asia/Jakarta')::date;
  v_date      date;
  v_hash      text;
  v_idem      record;
  v_sup       record;
  v_inv       text := nullif(btrim(coalesce(p_supplier_invoice_no, '')), '');
  e           record;
  v_prod      record;
  v_unit      uuid;
  v_factor    numeric;
  v_qty       numeric;
  v_price     numeric;
  v_disc      numeric;
  v_raw       text;
  v_lt        numeric;
  v_n_lines   int;
  v_lts       numeric[] := '{}';
  v_alloc     numeric[] := '{}';
  v_calc      jsonb := '[]'::jsonb;
  v_subtotal  numeric := 0;
  v_hdisc     numeric;
  v_other     numeric;
  v_adj       numeric;
  v_total     numeric;
  v_sumalloc  numeric := 0;
  v_maxi      int := 1;
  i           int;
  v_pid       uuid := gen_random_uuid();
  v_number    text;
  v_paid      numeric;
  v_due       date;
  v_stock     jsonb := '[]'::jsonb;
  v_stock_res jsonb;
  v_result    jsonb;
begin
  if v_company is null then
    raise exception 'Sesi tidak valid' using errcode = '42501';
  end if;
  if not app.has_permission('purchases.post') then
    raise exception 'Anda tidak berwenang mencatat pembelian' using errcode = '42501';
  end if;
  if p_payment_type not in ('cash', 'credit') then
    raise exception 'Jenis pembayaran harus tunai atau kredit' using errcode = '22023';
  end if;
  v_date := coalesce(p_purchase_date, v_today);
  if v_date > v_today then
    raise exception 'Tanggal pembelian tidak boleh di masa depan' using errcode = '22023';
  end if;

  if p_idempotency_key is not null then
    v_hash := md5(concat_ws('|', p_supplier_id::text, p_warehouse_id::text, v_date::text, p_payment_type,
                            coalesce(p_due_date::text, ''), coalesce(v_inv, ''), coalesce(p_discount::text, ''),
                            coalesce(p_other_cost::text, ''), coalesce(p_paid_amount::text, ''),
                            coalesce(p_payment_method, ''), coalesce(p_notes, ''), p_lines::text));
    select * into v_idem from app.idempotency_begin(v_company, 'purchase', p_idempotency_key, v_hash);
    if not v_idem.is_new then
      return v_idem.response;
    end if;
  end if;

  select s.id, s.is_active, s.payment_term_days into v_sup
  from public.suppliers s where s.id = p_supplier_id and s.company_id = v_company;
  if v_sup.id is null then
    raise exception 'Supplier tidak ditemukan' using errcode = '22023';
  end if;
  if not v_sup.is_active then
    raise exception 'Supplier tidak aktif' using errcode = '22023';
  end if;
  if not exists (select 1 from public.warehouses w
                 where w.id = p_warehouse_id and w.company_id = v_company and w.is_active) then
    raise exception 'Gudang tidak ditemukan atau tidak aktif' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Daftar barang tidak boleh kosong' using errcode = '22023';
  end if;
  v_n_lines := jsonb_array_length(p_lines);
  if v_n_lines > 500 then
    raise exception 'Maksimal 500 baris per faktur' using errcode = '22023';
  end if;

  -- Tahap 1: validasi baris dan hitung nilai baris.
  for e in select x.value as elem, x.ordinality::int as n
           from jsonb_array_elements(p_lines) with ordinality as x loop
    if jsonb_typeof(e.elem) <> 'object' then
      raise exception 'Baris % tidak valid', e.n using errcode = '22023';
    end if;
    begin
      select p.id, p.name, p.status, p.base_unit_id into v_prod
      from public.products p
      where p.id = (e.elem ->> 'product_id')::uuid and p.company_id = v_company;
    exception when invalid_text_representation then
      raise exception 'Baris %: produk tidak valid', e.n using errcode = '22023';
    end;
    if v_prod.id is null then
      raise exception 'Baris %: produk tidak ditemukan', e.n using errcode = '22023';
    end if;
    if v_prod.status <> 'active' then
      raise exception 'Baris %: produk "%" diarsipkan', e.n, v_prod.name using errcode = '22023';
    end if;

    v_qty := app.try_numeric(e.elem ->> 'quantity');
    if v_qty is null or v_qty <= 0 or v_qty > 1000000000 then
      raise exception 'Baris % (%): jumlah tidak valid', e.n, v_prod.name using errcode = '22023';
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
      select pu.factor_to_base into v_factor from public.product_units pu
      where pu.product_id = v_prod.id and pu.unit_id = v_unit and pu.company_id = v_company;
      if v_factor is null then
        raise exception 'Baris % (%): satuan tidak terdaftar untuk produk ini', e.n, v_prod.name
          using errcode = '22023';
      end if;
    end if;
    if round(v_qty * v_factor, 4) <= 0 then
      raise exception 'Baris % (%): jumlah terlalu kecil', e.n, v_prod.name using errcode = '22023';
    end if;

    v_price := app.try_numeric(e.elem ->> 'unit_price');
    if v_price is null or v_price < 0 or v_price > 1000000000000 then
      raise exception 'Baris % (%): harga tidak valid', e.n, v_prod.name using errcode = '22023';
    end if;
    v_raw := nullif(btrim(coalesce(e.elem ->> 'discount', '')), '');
    if v_raw is null then
      v_disc := 0;
    else
      v_disc := app.try_numeric(v_raw);
      if v_disc is null or v_disc < 0 then
        raise exception 'Baris % (%): diskon tidak valid', e.n, v_prod.name using errcode = '22023';
      end if;
    end if;
    v_lt := round(v_price * v_qty - v_disc, 2);
    if v_lt < 0 then
      raise exception 'Baris % (%): diskon melebihi nilai barang', e.n, v_prod.name using errcode = '22023';
    end if;

    v_lts := v_lts || v_lt;
    v_subtotal := v_subtotal + v_lt;
    v_calc := v_calc || jsonb_build_object(
      'product_id', v_prod.id, 'unit_id', v_unit, 'quantity', v_qty, 'factor', v_factor,
      'qty_base', round(v_qty * v_factor, 4), 'unit_price', round(v_price, 2),
      'discount', round(v_disc, 2), 'line_total', v_lt,
      'note', nullif(btrim(coalesce(e.elem ->> 'note', '')), ''));
  end loop;

  -- Tahap 2: diskon & biaya header, dibagi sebanding nilai baris (sisa pembulatan ke baris terbesar).
  v_hdisc := round(coalesce(p_discount, 0), 2);
  v_other := round(coalesce(p_other_cost, 0), 2);
  if v_hdisc < 0 or v_other < 0 then
    raise exception 'Diskon dan biaya tidak boleh negatif' using errcode = '22023';
  end if;
  if v_hdisc > v_subtotal then
    raise exception 'Diskon melebihi total barang' using errcode = '22023';
  end if;
  v_adj := v_other - v_hdisc;
  if v_adj <> 0 and v_subtotal = 0 then
    raise exception 'Diskon/biaya tambahan tidak dapat dibagi karena nilai barang 0' using errcode = '22023';
  end if;
  v_total := v_subtotal + v_adj;

  for i in 1 .. v_n_lines loop
    if v_adj = 0 then
      v_alloc := v_alloc || 0::numeric;
    else
      v_alloc := v_alloc || round(v_adj * v_lts[i] / v_subtotal, 2);
    end if;
    v_sumalloc := v_sumalloc + v_alloc[i];
    if v_lts[i] > v_lts[v_maxi] then v_maxi := i; end if;
  end loop;
  v_alloc[v_maxi] := v_alloc[v_maxi] + (v_adj - v_sumalloc);

  -- Tahap 3: pembayaran.
  if p_payment_type = 'cash' then
    v_paid := v_total;
    v_due := null;
  else
    v_paid := round(coalesce(p_paid_amount, 0), 2);
    if v_paid < 0 or v_paid > v_total then
      raise exception 'Uang muka tidak boleh melebihi total faktur' using errcode = '22023';
    end if;
    v_due := coalesce(p_due_date, v_date + v_sup.payment_term_days);
    if v_due < v_date then
      raise exception 'Jatuh tempo tidak boleh sebelum tanggal pembelian' using errcode = '22023';
    end if;
  end if;
  if v_paid > 0 and (p_payment_method is null or p_payment_method not in ('cash', 'transfer', 'qris', 'other')) then
    raise exception 'Pilih metode pembayaran' using errcode = '22023';
  end if;

  v_number := app.next_doc_number(v_company, 'purchase', v_date);

  begin
    insert into public.purchases (id, company_id, doc_number, supplier_id, warehouse_id, purchase_date, due_date,
                                  supplier_invoice_no, payment_type, subtotal, discount_amount, other_cost, total,
                                  paid_amount, notes, created_by)
    values (v_pid, v_company, v_number, p_supplier_id, p_warehouse_id, v_date, v_due,
            v_inv, p_payment_type, v_subtotal, v_hdisc, v_other, v_total,
            v_paid, nullif(btrim(coalesce(p_notes, '')), ''), v_user);
  exception when unique_violation then
    raise exception 'Nomor faktur supplier "%" sudah pernah dicatat untuk supplier ini', v_inv
      using errcode = '23505';
  end;

  for i in 1 .. v_n_lines loop
    insert into public.purchase_lines (company_id, purchase_id, line_no, product_id, unit_id, quantity, factor,
                                       qty_base, unit_price, discount_amount, line_total, landed_total, note)
    values (v_company, v_pid, i,
            (v_calc -> (i - 1) ->> 'product_id')::uuid, (v_calc -> (i - 1) ->> 'unit_id')::uuid,
            (v_calc -> (i - 1) ->> 'quantity')::numeric, (v_calc -> (i - 1) ->> 'factor')::numeric,
            (v_calc -> (i - 1) ->> 'qty_base')::numeric, (v_calc -> (i - 1) ->> 'unit_price')::numeric,
            (v_calc -> (i - 1) ->> 'discount')::numeric, v_lts[i], v_lts[i] + v_alloc[i],
            v_calc -> (i - 1) ->> 'note');
    v_stock := v_stock || jsonb_build_object(
      'product_id', v_calc -> (i - 1) -> 'product_id', 'unit_id', v_calc -> (i - 1) -> 'unit_id',
      'quantity', v_calc -> (i - 1) -> 'quantity', 'total_value', v_lts[i] + v_alloc[i]);
  end loop;

  v_stock_res := app.post_stock_doc(v_company, v_user, 'purchase', p_warehouse_id, v_date,
                                    'Pembelian ' || v_number, null, v_stock, null,
                                    v_number, 'purchase', v_pid);
  update public.purchases
     set stock_document_id = (v_stock_res ->> 'document_id')::uuid
   where id = v_pid;

  if v_paid > 0 then
    insert into public.purchase_payments (company_id, doc_number, purchase_id, supplier_id, amount, method,
                                          paid_date, reference, notes, created_by)
    values (v_company, app.next_doc_number(v_company, 'supplier_payment', v_date), v_pid, p_supplier_id, v_paid,
            p_payment_method, v_date, null,
            case when p_payment_type = 'cash' then 'Pembayaran tunai saat pembelian' else 'Uang muka' end, v_user);
  end if;

  v_result := jsonb_build_object('purchase_id', v_pid, 'doc_number', v_number, 'total', v_total,
                                 'paid', v_paid, 'balance_due', v_total - v_paid);
  if p_idempotency_key is not null then
    perform app.idempotency_complete(v_company, 'purchase', p_idempotency_key, v_result);
  end if;
  return v_result;
end;
$$;
revoke all on function public.post_purchase(uuid, uuid, jsonb, date, text, date, text, numeric, numeric, numeric, text, text, text)
  from public, anon;
grant execute on function public.post_purchase(uuid, uuid, jsonb, date, text, date, text, numeric, numeric, numeric, text, text, text)
  to authenticated;

-- ===================================================== fungsi: pembayaran utang
create or replace function public.record_purchase_payment(
  p_purchase_id      uuid,
  p_amount           numeric,
  p_method           text,
  p_paid_date        date default null,
  p_reference        text default null,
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
  v_today   date := (now() at time zone 'Asia/Jakarta')::date;
  v_date    date := coalesce(p_paid_date, (now() at time zone 'Asia/Jakarta')::date);
  v_amount  numeric := round(coalesce(p_amount, 0), 2);
  v_p       record;
  v_hash    text;
  v_idem    record;
  v_number  text;
  v_result  jsonb;
begin
  if v_company is null or not app.has_permission('purchases.pay') then
    raise exception 'Anda tidak berwenang mencatat pembayaran supplier' using errcode = '42501';
  end if;
  if v_amount <= 0 then
    raise exception 'Jumlah pembayaran harus lebih dari 0' using errcode = '22023';
  end if;
  if p_method is null or p_method not in ('cash', 'transfer', 'qris', 'other') then
    raise exception 'Pilih metode pembayaran' using errcode = '22023';
  end if;
  if v_date > v_today then
    raise exception 'Tanggal pembayaran tidak boleh di masa depan' using errcode = '22023';
  end if;

  if p_idempotency_key is not null then
    v_hash := md5(concat_ws('|', p_purchase_id::text, v_amount::text, p_method, v_date::text,
                            coalesce(p_reference, ''), coalesce(p_notes, '')));
    select * into v_idem from app.idempotency_begin(v_company, 'purchase_payment', p_idempotency_key, v_hash);
    if not v_idem.is_new then
      return v_idem.response;
    end if;
  end if;

  select p.id, p.supplier_id, p.purchase_date, p.balance_due, p.doc_number into v_p
  from public.purchases p
  where p.id = p_purchase_id and p.company_id = v_company
  for update;
  if v_p.id is null then
    raise exception 'Faktur pembelian tidak ditemukan' using errcode = '22023';
  end if;
  if v_date < v_p.purchase_date then
    raise exception 'Tanggal pembayaran sebelum tanggal pembelian' using errcode = '22023';
  end if;
  if v_amount > v_p.balance_due then
    raise exception 'Pembayaran melebihi sisa utang (sisa %)', trim_scale(v_p.balance_due)::text
      using errcode = '23514';
  end if;

  v_number := app.next_doc_number(v_company, 'supplier_payment', v_date);
  insert into public.purchase_payments (company_id, doc_number, purchase_id, supplier_id, amount, method,
                                        paid_date, reference, notes, created_by)
  values (v_company, v_number, p_purchase_id, v_p.supplier_id, v_amount, p_method, v_date,
          nullif(btrim(coalesce(p_reference, '')), ''), nullif(btrim(coalesce(p_notes, '')), ''), v_user);
  update public.purchases set paid_amount = paid_amount + v_amount where id = p_purchase_id;

  v_result := jsonb_build_object('doc_number', v_number, 'amount', v_amount,
                                 'balance_due', v_p.balance_due - v_amount);
  if p_idempotency_key is not null then
    perform app.idempotency_complete(v_company, 'purchase_payment', p_idempotency_key, v_result);
  end if;
  return v_result;
end;
$$;
revoke all on function public.record_purchase_payment(uuid, numeric, text, date, text, text, text) from public, anon;
grant execute on function public.record_purchase_payment(uuid, numeric, text, date, text, text, text) to authenticated;

create or replace function public.void_purchase_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_pay     record;
  v_voided  timestamptz;
begin
  if v_company is null or not app.has_permission('purchases.pay') then
    raise exception 'Anda tidak berwenang membatalkan pembayaran' using errcode = '42501';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'Alasan pembatalan wajib diisi' using errcode = '22023';
  end if;

  select pp.id, pp.purchase_id, pp.amount into v_pay
  from public.purchase_payments pp
  where pp.id = p_payment_id and pp.company_id = v_company;
  if v_pay.id is null then
    raise exception 'Pembayaran tidak ditemukan' using errcode = '22023';
  end if;
  -- kunci faktur dulu agar konsisten dengan pembayaran lain
  perform 1 from public.purchases p where p.id = v_pay.purchase_id for update;
  select pp.voided_at into v_voided from public.purchase_payments pp where pp.id = p_payment_id for update;
  if v_voided is not null then
    raise exception 'Pembayaran sudah dibatalkan' using errcode = '23514';
  end if;

  update public.purchase_payments
     set voided_at = now(), voided_by = auth.uid(), void_reason = btrim(p_reason)
   where id = p_payment_id;
  update public.purchases set paid_amount = paid_amount - v_pay.amount where id = v_pay.purchase_id;
end;
$$;
revoke all on function public.void_purchase_payment(uuid, text) from public, anon;
grant execute on function public.void_purchase_payment(uuid, text) to authenticated;

-- ========================================================= fungsi: retur beli
-- p_lines: [{"purchase_line_id": uuid, "quantity": n (satuan baris faktur), "note"?}]
create or replace function public.post_purchase_return(
  p_purchase_id      uuid,
  p_lines            jsonb,
  p_return_date      date default null,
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
  v_company   uuid := app.current_company_id();
  v_user      uuid := auth.uid();
  v_today     date := (now() at time zone 'Asia/Jakarta')::date;
  v_date      date := coalesce(p_return_date, (now() at time zone 'Asia/Jakarta')::date);
  v_hash      text;
  v_idem      record;
  v_pur       record;
  e           record;
  pl          record;
  v_qty       numeric;
  v_base      numeric;
  v_value     numeric;
  v_total     numeric := 0;
  v_rid       uuid := gen_random_uuid();
  v_number    text;
  v_seen      uuid[] := '{}';
  v_plid      uuid;
  v_calc      jsonb := '[]'::jsonb;
  v_stock     jsonb := '[]'::jsonb;
  v_stock_res jsonb;
  v_result    jsonb;
  i           int;
  n_lines     int;
begin
  if v_company is null or not app.has_permission('purchases.return') then
    raise exception 'Anda tidak berwenang membuat retur pembelian' using errcode = '42501';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'Alasan retur wajib diisi' using errcode = '22023';
  end if;
  if v_date > v_today then
    raise exception 'Tanggal retur tidak boleh di masa depan' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Pilih barang yang diretur' using errcode = '22023';
  end if;
  n_lines := jsonb_array_length(p_lines);
  if n_lines > 500 then
    raise exception 'Terlalu banyak baris' using errcode = '22023';
  end if;

  if p_idempotency_key is not null then
    v_hash := md5(concat_ws('|', p_purchase_id::text, v_date::text, coalesce(p_reason, ''),
                            coalesce(p_notes, ''), p_lines::text));
    select * into v_idem from app.idempotency_begin(v_company, 'purchase_return', p_idempotency_key, v_hash);
    if not v_idem.is_new then
      return v_idem.response;
    end if;
  end if;

  select p.id, p.supplier_id, p.warehouse_id, p.purchase_date into v_pur
  from public.purchases p
  where p.id = p_purchase_id and p.company_id = v_company
  for update;
  if v_pur.id is null then
    raise exception 'Faktur pembelian tidak ditemukan' using errcode = '22023';
  end if;
  if v_date < v_pur.purchase_date then
    raise exception 'Tanggal retur sebelum tanggal pembelian' using errcode = '22023';
  end if;

  for e in select x.value as elem, x.ordinality::int as n
           from jsonb_array_elements(p_lines) with ordinality as x loop
    if jsonb_typeof(e.elem) <> 'object' then
      raise exception 'Baris % tidak valid', e.n using errcode = '22023';
    end if;
    begin
      v_plid := (e.elem ->> 'purchase_line_id')::uuid;
    exception when invalid_text_representation then
      raise exception 'Baris %: barang tidak valid', e.n using errcode = '22023';
    end;
    if v_plid = any (v_seen) then
      raise exception 'Baris %: barang yang sama muncul dua kali', e.n using errcode = '22023';
    end if;
    v_seen := v_seen || v_plid;

    select l.id, l.product_id, l.unit_id, l.factor, l.qty_base, l.landed_total, l.returned_qty_base,
           l.returned_value, pr.name as product_name
      into pl
    from public.purchase_lines l
    join public.products pr on pr.id = l.product_id
    where l.id = v_plid and l.purchase_id = p_purchase_id and l.company_id = v_company
    for update of l;
    if pl.id is null then
      raise exception 'Baris %: barang tidak ada pada faktur ini', e.n using errcode = '22023';
    end if;

    v_qty := app.try_numeric(e.elem ->> 'quantity');
    if v_qty is null or v_qty <= 0 then
      raise exception 'Baris % (%): jumlah retur tidak valid', e.n, pl.product_name using errcode = '22023';
    end if;
    v_base := round(v_qty * pl.factor, 4);
    if v_base <= 0 then
      raise exception 'Baris % (%): jumlah terlalu kecil', e.n, pl.product_name using errcode = '22023';
    end if;
    if v_base > pl.qty_base - pl.returned_qty_base then
      raise exception 'Baris % (%): retur melebihi sisa yang bisa diretur (% satuan dasar)',
        e.n, pl.product_name, trim_scale(pl.qty_base - pl.returned_qty_base)::text using errcode = '23514';
    end if;

    if v_base = pl.qty_base - pl.returned_qty_base then
      v_value := pl.landed_total - pl.returned_value;            -- sisa penuh: tanpa selisih pembulatan
    else
      v_value := round(pl.landed_total * v_base / pl.qty_base, 2);
    end if;
    v_total := v_total + v_value;

    v_calc := v_calc || jsonb_build_object('pl', pl.id, 'product_id', pl.product_id, 'unit_id', pl.unit_id,
                                           'quantity', v_qty, 'qty_base', v_base, 'value', v_value,
                                           'note', nullif(btrim(coalesce(e.elem ->> 'note', '')), ''));
    v_stock := v_stock || jsonb_build_object('product_id', pl.product_id, 'unit_id', pl.unit_id,
                                             'quantity', v_qty, 'total_value', v_value);
  end loop;

  v_number := app.next_doc_number(v_company, 'purchase_return', v_date);
  insert into public.purchase_returns (id, company_id, doc_number, purchase_id, supplier_id, warehouse_id,
                                       return_date, reason, total_amount, notes, created_by)
  values (v_rid, v_company, v_number, p_purchase_id, v_pur.supplier_id, v_pur.warehouse_id, v_date,
          btrim(p_reason), v_total, nullif(btrim(coalesce(p_notes, '')), ''), v_user);

  for i in 1 .. n_lines loop
    insert into public.purchase_return_lines (company_id, return_id, line_no, purchase_line_id, product_id,
                                              unit_id, quantity, qty_base, line_value, note)
    values (v_company, v_rid, i, (v_calc -> (i - 1) ->> 'pl')::uuid,
            (v_calc -> (i - 1) ->> 'product_id')::uuid, (v_calc -> (i - 1) ->> 'unit_id')::uuid,
            (v_calc -> (i - 1) ->> 'quantity')::numeric, (v_calc -> (i - 1) ->> 'qty_base')::numeric,
            (v_calc -> (i - 1) ->> 'value')::numeric, v_calc -> (i - 1) ->> 'note');
    update public.purchase_lines
       set returned_qty_base = returned_qty_base + (v_calc -> (i - 1) ->> 'qty_base')::numeric,
           returned_value    = returned_value + (v_calc -> (i - 1) ->> 'value')::numeric
     where id = (v_calc -> (i - 1) ->> 'pl')::uuid;
  end loop;

  v_stock_res := app.post_stock_doc(v_company, v_user, 'purchase_return', v_pur.warehouse_id, v_date,
                                    btrim(p_reason), null, v_stock, null, v_number, 'purchase_return', v_rid);
  update public.purchase_returns
     set stock_document_id = (v_stock_res ->> 'document_id')::uuid
   where id = v_rid;
  update public.purchases set returned_amount = returned_amount + v_total where id = p_purchase_id;

  v_result := jsonb_build_object('return_id', v_rid, 'doc_number', v_number, 'total', v_total);
  if p_idempotency_key is not null then
    perform app.idempotency_complete(v_company, 'purchase_return', p_idempotency_key, v_result);
  end if;
  return v_result;
end;
$$;
revoke all on function public.post_purchase_return(uuid, jsonb, date, text, text, text) from public, anon;
grant execute on function public.post_purchase_return(uuid, jsonb, date, text, text, text) to authenticated;

-- ============================================================ utang supplier
-- Ringkasan per supplier yang masih punya sisa utang (atau lebih bayar). SECURITY INVOKER.
create or replace function public.supplier_payables()
returns table (
  supplier_id      uuid,
  code             text,
  name             text,
  purchase_count   bigint,
  total_purchases  numeric,
  total_returns    numeric,
  total_paid       numeric,
  balance_due      numeric,
  overdue_amount   numeric,
  next_due_date    date
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_company uuid := app.current_company_id();
  v_today   date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if v_company is null or not app.has_permission('purchases.view') then
    raise exception 'Anda tidak berwenang melihat utang supplier' using errcode = '42501';
  end if;
  return query
  select s.id, s.code, s.name,
         count(p.id),
         coalesce(sum(p.total), 0),
         coalesce(sum(p.returned_amount), 0),
         coalesce(sum(p.paid_amount), 0),
         coalesce(sum(p.balance_due), 0),
         coalesce(sum(p.balance_due) filter (where p.due_date < v_today and p.balance_due > 0), 0),
         min(p.due_date) filter (where p.balance_due > 0)
  from public.suppliers s
  join public.purchases p on p.supplier_id = s.id and p.company_id = s.company_id
  where s.company_id = v_company
  group by s.id, s.code, s.name
  having coalesce(sum(p.balance_due), 0) <> 0
  order by coalesce(sum(p.balance_due) filter (where p.due_date < v_today and p.balance_due > 0), 0) desc,
           coalesce(sum(p.balance_due), 0) desc, s.name;
end;
$$;
revoke all on function public.supplier_payables() from public, anon;
grant execute on function public.supplier_payables() to authenticated;
