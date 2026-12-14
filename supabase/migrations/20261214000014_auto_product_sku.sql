-- =============================================================================
-- Migration 0014 — SKU otomatis untuk produk baru
-- =============================================================================
-- Bila SKU kosong saat INSERT, dibuatkan "SKU-000001", "SKU-000002", ... per perusahaan.
-- Penghitung dinaikkan secara atomik (INSERT ... ON CONFLICT DO UPDATE) sehingga aman dari
-- balapan; kode yang sudah dipakai SKU manual dilewati. SKU yang diisi manual tidak diubah.

create table if not exists public.product_sku_counters (
  company_id uuid primary key references public.companies(id) on delete cascade,
  last_value bigint not null default 0
);
alter table public.product_sku_counters enable row level security;
-- RLS aktif tanpa policy + tanpa hak tabel = tertutup untuk klien; hanya trigger di bawah yang menulis.
revoke all on public.product_sku_counters from anon, authenticated;

create or replace function app.auto_product_sku()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n         bigint;
  candidate text;
  tries     int := 0;
begin
  if new.sku is not null and btrim(new.sku) <> '' then
    return new;
  end if;

  loop
    insert into public.product_sku_counters as c (company_id, last_value)
    values (new.company_id, 1)
    on conflict (company_id) do update set last_value = c.last_value + 1
    returning c.last_value into n;

    candidate := 'SKU-' || lpad(n::text, 6, '0');
    exit when not exists (
      select 1 from public.products p where p.company_id = new.company_id and p.sku = candidate
    );

    tries := tries + 1;
    if tries >= 100 then
      raise exception 'Gagal membuat SKU otomatis; isi SKU secara manual' using errcode = '23505';
    end if;
  end loop;

  new.sku := candidate;
  return new;
end;
$$;

revoke execute on function app.auto_product_sku() from public, anon;

-- Trigger BEFORE berjalan berurutan menurut nama; "..._auto_sku" mendahului "..._guard" (yang merapikan SKU).
create trigger trg_products_auto_sku before insert on public.products
  for each row execute function app.auto_product_sku();
