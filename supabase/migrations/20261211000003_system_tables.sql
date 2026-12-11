-- =============================================================================
-- Migration 0003 — Tabel sistem: pengaturan, penomoran dokumen, notifikasi, idempotency
-- =============================================================================

create table public.app_settings (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete restrict,
  key          text not null check (key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$'),
  value        jsonb not null,
  description  text,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  unique (company_id, key)
);
create trigger trg_app_settings_updated before update on public.app_settings
  for each row execute function app.set_updated_at();

-- Konfigurasi format nomor dokumen per jenis.
create table public.document_sequence_configs (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete restrict,
  doc_type      text not null check (doc_type ~ '^[a-z_]+$'),
  prefix        text not null check (prefix ~ '^[A-Z0-9]{1,10}$'),
  padding       int  not null default 5 check (padding between 1 and 10),
  reset_period  text not null default 'monthly' check (reset_period in ('never', 'yearly', 'monthly')),
  unique (company_id, doc_type)
);

-- Penghitung nomor. Hanya dapat disentuh fungsi server (tanpa policy RLS).
create table public.document_sequences (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete restrict,
  doc_type     text not null,
  period_key   text not null,
  last_number  bigint not null default 0 check (last_number >= 0),
  unique (company_id, doc_type, period_key)
);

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
    else upper(left(regexp_replace(p_doc_type, '[^a-z0-9]', '', 'g'), 6))
  end
$$;

-- Nomor dokumen atomik & aman untuk banyak kasir bersamaan:
-- INSERT ... ON CONFLICT DO UPDATE mengunci baris penghitung sampai transaksi pemanggil selesai.
-- Contoh hasil: INV/2612/00001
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
  v_reset   text := 'monthly';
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
    v_reset   := 'monthly';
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

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  type        text not null default 'info' check (type in ('info', 'warning', 'error', 'success')),
  title       text not null,
  body        text,
  link        text,
  is_read     boolean not null default false,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, is_read, created_at desc);

-- Idempotency: mencegah transaksi/webhook diproses dua kali.
create table public.idempotency_keys (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(id) on delete cascade,
  scope         text not null,
  key           text not null check (length(key) between 8 and 200),
  request_hash  text not null,
  status        text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  response      jsonb,
  created_at    timestamptz not null default now(),
  completed_at  timestamptz,
  unique (company_id, scope, key)
);
create index idempotency_keys_created_idx on public.idempotency_keys (created_at);

-- Dipanggil di AWAL fungsi posting (dalam transaksi yang sama dengan posting).
-- is_new=true  → lanjutkan memproses.
-- is_new=false → permintaan ulang; kembalikan `response` yang tersimpan.
-- Permintaan paralel dengan key sama menunggu transaksi pertama selesai (lock unique index),
-- lalu melihat hasil final — tidak mungkin terjadi pemrosesan ganda.
create or replace function app.idempotency_begin(
  p_company_id   uuid,
  p_scope        text,
  p_key          text,
  p_request_hash text
)
returns table (is_new boolean, response jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id   uuid;
  v_hash text;
  v_resp jsonb;
  v_status text;
begin
  insert into public.idempotency_keys (company_id, scope, key, request_hash)
  values (p_company_id, p_scope, p_key, p_request_hash)
  on conflict (company_id, scope, key) do nothing
  returning id into v_id;

  if v_id is not null then
    return query select true, null::jsonb;
    return;
  end if;

  select k.request_hash, k.response, k.status into v_hash, v_resp, v_status
  from public.idempotency_keys k
  where k.company_id = p_company_id and k.scope = p_scope and k.key = p_key;

  if v_hash is distinct from p_request_hash then
    raise exception 'Idempotency key % dipakai ulang dengan isi permintaan berbeda', p_key
      using errcode = '22023';
  end if;

  if v_status <> 'completed' then
    raise exception 'Permintaan dengan idempotency key % masih diproses', p_key
      using errcode = '55P03';
  end if;

  return query select false, v_resp;
end;
$$;

create or replace function app.idempotency_complete(
  p_company_id uuid,
  p_scope      text,
  p_key        text,
  p_response   jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.idempotency_keys
     set status = 'completed', response = p_response, completed_at = now()
   where company_id = p_company_id and scope = p_scope and key = p_key;
$$;
